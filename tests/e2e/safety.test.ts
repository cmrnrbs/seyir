// The built start screen on a TV whose service bridge can, or cannot, reach the Homebrew Channel service:
// on a rooted TV that service would let an opened site take the TV over (src/home/safety.ts).
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000 });

const HOME = pathToFileURL(fileURLToPath(new URL('../../dist/app/index.html', import.meta.url))).href;
const SITE = 'https://site.test/';
const failed = (errorText: string) => JSON.stringify({ returnValue: false, errorCode: -1, errorText });
const ROOTED = JSON.stringify({ returnValue: true, root: true });
const MISSING = failed('Service does not exist: org.webosbrew.hbchannel.service.');
const DENIED = failed('Denied method call "getConfiguration" for category "/"');

let browser: Browser;
let page: Page;
const pageErrors: Error[] = [];

beforeAll(async () => {
  browser = await chromium.launch();
});
afterAll(async () => void (await browser?.close()));
afterEach(async () => {
  await page.context().close();
  expect(pageErrors.splice(0)).toEqual([]);
});

/** The start screen on a TV whose Homebrew service gives this answer (null: none at all). */
async function start(answer: string | null, { launch = {}, clock = false } = {}): Promise<void> {
  page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'tr-TR' })).newPage();
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (error) => pageErrors.push(error));
  if (clock) await page.clock.install();
  await page.addInitScript(
    ([first, launched, site]) => {
      const tv = window as any;
      tv.answer = first;
      tv.calls = [];
      tv.webOSSystem = { launchParams: launched, platformBack() {} };
      tv.PalmServiceBridge = function (this: any) {
        this.call = (uri: string, payload: string) => {
          tv.calls.push([uri, JSON.parse(payload)]);
          const reply = uri.includes('hbchannel') ? tv.answer : '{"returnValue":true}';
          if (reply !== null) setTimeout(() => this.onservicecallback(reply), 0);
        };
      };
      if (location.protocol === 'file:') localStorage.setItem('tvb:sites', JSON.stringify([{ url: site, name: 'Deneme' }]));
    },
    [answer, JSON.stringify(launch), SITE] as const,
  );
  await page.route(/^https:/, (route) => route.abort());
  await page.route(`${SITE}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>site</h1>' }));
  await page.goto(HOME);
}

const tile = () => page.locator('.tiles .open', { hasText: 'Deneme' });
const box = () => page.locator('#blocked');
const banner = () => page.locator('#safety-banner');
const onSite = () => expect.poll(() => page.url()).toBe(SITE);

describe('a TV on which the Homebrew Channel service can be reached', () => {
  it('opens no site, from a tile or the address bar, and says why', async () => {
    await start(ROOTED);
    await expect.poll(() => banner().textContent()).toContain('Seyir siteleri açmıyor');
    await tile().click();
    await expect.poll(() => box().isVisible()).toBe(true);
    expect(await box().textContent()).toContain('tam denetimini alabileceği');
    expect(await box().textContent()).toContain(SITE);
    await box().getByRole('button', { name: 'Kapat' }).click();
    expect(await box().isVisible()).toBe(false);
    expect(await tile().evaluate((node) => node === document.activeElement)).toBe(true);

    await page.locator('#address').fill('site.test');
    await page.locator('#go').click();
    await expect.poll(() => box().isVisible()).toBe(true);
    expect(page.url()).toBe(HOME);
  });

  it('can still hand the page to the TV’s own browser', async () => {
    await start(ROOTED);
    await tile().click();
    await box().getByRole('button', { name: 'TV tarayıcısında aç' }).click();
    await expect.poll(() => box().isVisible()).toBe(false);
    expect(await page.evaluate(() => (window as any).calls.at(-1))).toEqual([
      'luna://com.webos.applicationManager/launch',
      { id: 'com.webos.app.browser', params: { target: SITE } },
    ]);
    expect(page.url()).toBe(HOME);
  });

  it('does not follow a link sent to the TV, at launch or later', async () => {
    await start(ROOTED, { launch: { target: SITE } });
    await expect.poll(() => box().isVisible()).toBe(true);
    await box().getByRole('button', { name: 'Kapat' }).click();
    await page.evaluate((url) => document.dispatchEvent(new CustomEvent('webOSRelaunch', { detail: { target: url } })), SITE);
    await expect.poll(() => box().isVisible()).toBe(true);
    expect(page.url()).toBe(HOME);
  });
});

describe('a TV on which that service is out of reach', () => {
  it('opens sites as ever when there is no such service', async () => {
    await start(MISSING);
    expect(await banner().isVisible()).toBe(false);
    await tile().click();
    await onSite();
  });

  it('opens sites when the TV refuses the app the call', async () => {
    await start(DENIED);
    await tile().click();
    await onSite();
  });
});

describe('a TV whose answer does not come', () => {
  it('opens nothing until one does', async () => {
    await start(null, { clock: true });
    await tile().click();
    await page.clock.fastForward(11_000);
    await expect.poll(() => box().isVisible()).toBe(true);
    expect(await box().textContent()).toContain('Güvenlik denetimi yanıt vermedi');
    expect(page.url()).toBe(HOME);

    await page.evaluate((answer) => ((window as any).answer = answer), MISSING);
    await box().getByRole('button', { name: 'Yeniden dene' }).click();
    await onSite();
  });
});

describe('the privacy policy', () => {
  it('opens from the settings, is read with the arrow keys and leaves the way it came', async () => {
    await start(MISSING);
    await page.getByRole('button', { name: 'Ayarlar', exact: true }).click();
    await page.getByRole('button', { name: 'Oku', exact: true }).click();
    const focused = () => page.evaluate(() => document.activeElement?.querySelector('h3')?.textContent ?? document.activeElement?.textContent);
    await expect.poll(focused).toBe('Kısaca');
    expect(await page.locator('#privacy').textContent()).toContain('cihazın benzersiz kimliğini okuyabilir');
    expect(await page.locator('#privacy').textContent()).toContain('güvenlik açığı bildirimi için: github.com/cmrnrbs/seyir');
    const titles = [];
    for (let step = 0; step < 5; step++) {
      await page.keyboard.press('ArrowDown');
      titles.push(await focused());
    }
    expect(titles).toEqual(['Bu TV’de saklananlar', 'İnternete gidenler', 'Sitelerin görebildikleri', 'Önemli: TV’nizin bilgileri', 'Engelleme']);
    await page.locator('#privacy .back').click();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('open-privacy');
  });
});
