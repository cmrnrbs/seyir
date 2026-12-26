// The built app, in a desktop Chromium that injects the script the way webOS does.
import type { Server } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { startFixtureServer } from '../../tools/serve-fixtures.mjs';
import appinfo from '../../app/appinfo.json';
import { AUTHOR } from '../../src/shared/about';
import { LANGUAGES } from '../../src/shared/i18n';
import { injectLikeWebOS } from './webos';

vi.setConfig({ testTimeout: 30_000 });

const file = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const SCRIPT = file('dist/app/webOSUserScripts/userScript.js');
const HOME = pathToFileURL(file('dist/app/index.html')).href;

let browser: Browser;
let servers: Server[] = [];
let origin = '';
let peer = '';
/** The same server under another name, which makes it another site. */
let other = '';
let page: Page;
const pageErrors: Error[] = [];

beforeAll(async () => {
  const [a, b] = await Promise.all([startFixtureServer(), startFixtureServer()]);
  servers = [a.server, b.server];
  origin = `http://127.0.0.1:${a.port}`;
  other = `http://localhost:${a.port}`;
  peer = `http://127.0.0.1:${b.port}`;
  // The TV starts a video without a press of a button, so the tests do too.
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});

afterAll(async () => {
  await browser?.close();
  servers.forEach((server) => server.close());
});

afterEach(async () => {
  await page.context().close();
  expect(pageErrors.splice(0)).toEqual([]);
});

/** A tab on a TV that speaks Turkish, unless a test says another language. */
async function newPage(locale = 'tr-TR'): Promise<Page> {
  page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, locale })).newPage();
  page.setDefaultTimeout(8_000);
  page.on('pageerror', (error) => pageErrors.push(error));
  return page;
}

/** What webOS gives a page: the launch parameters, and the event for a link sent while the app runs. */
async function fakeSystem(launched: object = {}): Promise<void> {
  await page.addInitScript(
    (initial) => {
      let value = initial;
      // What the TV does when the app is launched again while it is running.
      (window as any).relaunch = (params: object) => {
        value = JSON.stringify(params);
        document.dispatchEvent(new CustomEvent('webOSRelaunch', { detail: params }));
      };
      (window as any).webOSSystem = {
        platformBack: () => ((window as any).wentBack = true),
        get launchParams() {
          return value;
        },
      };
    },
    JSON.stringify(launched),
  );
}

async function open(path: string, system = false): Promise<void> {
  await newPage();
  if (system) await fakeSystem();
  await page.route(/^https:/, (route) => route.abort());
  // The ad server answers, so that only our blocking can make a request fail.
  await page.route('https://ad.doubleclick.net/**', (route) =>
    route.fulfill({ body: 'ad', headers: { 'access-control-allow-origin': '*' } }),
  );
  await injectLikeWebOS(page, SCRIPT);
  await page.goto(`${origin}/${path}`);
  await ready();
}

const ready = () => page.waitForSelector('html[data-tv-browser="injected"]', { state: 'attached' });
const menu = () => page.locator('#tvb-ui .top');
const toast = () => page.locator('#tvb-ui .toast');
const press = (name: string | RegExp) => page.locator('#tvb-ui').getByRole('button', { name, exact: true }).click();
const focusedLabel = () =>
  page.evaluate(() => (document.querySelector('#tvb-ui')!.shadowRoot!.activeElement ?? document.activeElement)?.textContent);

/** A key of the TV remote that a desktop keyboard does not have. */
async function remote(keyCode: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  for (const type of ['rawKeyDown', 'keyUp'] as const) {
    await session.send('Input.dispatchKeyEvent', { type, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  await session.detach();
}
const BACK = 461;
const RED = 403;

const video = <T>(read: (element: HTMLVideoElement) => T) => page.locator('video').evaluate(read);
const videoReady = () => page.waitForFunction(() => document.querySelector('video')!.readyState >= 1);
const headerVisibility = () => page.locator('header').evaluate((element) => getComputedStyle(element).visibility);

async function openPlayer(): Promise<void> {
  await videoReady();
  await remote(RED);
  await press(/^Video( \(\d+\))?$/);
  await press('TV oynatıcıda aç');
}

describe('popups and redirects', () => {
  it('blocks a popup to another site', async () => {
    await open('popup.html');
    await page.click('#cross');
    await expect.poll(() => toast().textContent()).toContain('Açılır pencere engellendi: localhost');
    expect(page.url()).toBe(`${origin}/popup.html`);
    expect(page.context().pages()).toHaveLength(1);
  });

  it('opens a same-site popup in this window', async () => {
    await open('popup.html');
    await page.click('#same');
    await page.waitForURL(`${origin}/timing.html`);
  });

  it('blocks a scripted redirect, and follows it when asked', async () => {
    await open('popup.html');
    await page.click('#redirect');
    await expect.poll(() => toast().textContent()).toContain('Yönlendirme engellendi');
    expect(page.url()).toBe(`${origin}/popup.html`);
    await press('Yine de aç');
    await page.waitForURL(`${other}/timing.html`);
  });

  it.each(['#link', '#blank'])('lets the viewer follow %s to another site', async (link) => {
    await open('popup.html');
    await page.click(link);
    await page.waitForURL(`${other}/timing.html`);
  });

  it('hides a link to an ad server, and refuses it if a script clicks it', async () => {
    await open('popup.html');
    expect(await page.locator('#ad').isVisible()).toBe(false);
    await page.locator('#ad').evaluate((link: HTMLAnchorElement) => link.click());
    await expect.poll(() => toast().textContent()).toContain('Reklam bağlantısı engellendi');
    expect(page.url()).toBe(`${origin}/popup.html`);
  });

  it('removes an invisible click trap', async () => {
    await open('popup.html?trap');
    await page.mouse.click(900, 500);
    await expect.poll(() => page.locator('#trap').count()).toBe(0);
    expect(page.url()).toBe(`${origin}/popup.html?trap`);
  });

  it('leaves the layer behind an open menu to the site, which closes the menu with it', async () => {
    await open('popup.html?menu');
    await page.mouse.click(400, 500);
    expect(await page.evaluate(() => (window as any).pressed)).toBe(true);
    expect(await page.locator('#layer, #menu').count()).toBe(0);
    await page.waitForTimeout(900);
    expect(await page.locator('#tvb-ui .toast').isVisible()).toBe(false);
  });

  it('removes a layer that is still in the way after the press', async () => {
    await open('popup.html?stays');
    await page.mouse.click(400, 500);
    await expect.poll(() => page.locator('#layer').count()).toBe(0);
    expect(await page.locator('#menu').count()).toBe(1);
  });
});

describe('ads and cookie banners', () => {
  it('hides ad boxes, removes ad frames and refuses ad requests', async () => {
    await open('ads.html');
    expect(await page.locator('#slot').isVisible()).toBe(false);
    expect(await page.locator('#frame').count()).toBe(0);
    expect(await page.evaluate(() => (window as any).tryAd())).toBe('refused');
  });

  it('leaves a site alone once blocking is switched off for it', async () => {
    await open('ads.html');
    await remote(RED);
    await Promise.all([page.waitForEvent('load'), press('Engelleme: açık')]);
    await ready();
    expect(await page.locator('#slot').isVisible()).toBe(true);
    expect(await page.evaluate(() => (window as any).tryAd())).toBe('loaded');
  });

  it('refuses cookies, never accepts them, and frees the page', async () => {
    await open('consent.html');
    await expect.poll(() => page.evaluate(() => (window as any).choices)).toEqual(['Reject all']);
    expect(await page.locator('#onetrust-consent-sdk').isVisible()).toBe(false);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe('auto');
  });

  it('handles a late Turkish banner and ignores an unrelated button', async () => {
    await open('consent-tr.html');
    await expect.poll(() => page.evaluate(() => (window as any).choices), { timeout: 5_000 }).toEqual(['Tümünü Reddet']);
  });
});

describe('TV player mode', () => {
  it('fills the screen over the page, takes remote keys and restores the page', async () => {
    await open('video.html');
    await openPlayer();
    expect(await page.locator('video').boundingBox()).toEqual({ x: 0, y: 0, width: 1280, height: 720 });
    expect(await headerVisibility()).toBe('hidden');
    await expect.poll(() => video((v) => v.paused)).toBe(false);

    await page.keyboard.press('ArrowRight');
    expect(await video((v) => v.currentTime)).toBeGreaterThanOrEqual(10);
    await page.keyboard.press('Enter');
    expect(await video((v) => v.paused)).toBe(true);

    await remote(BACK);
    expect(await video((v) => [v.style.cssText, v.controls])).toEqual(['', true]);
    expect(await headerVisibility()).toBe('visible');
    expect(page.url()).toBe(`${origin}/video.html`);
  });

  it('reaches its buttons with the arrow keys', async () => {
    await open('video.html');
    await openPlayer();
    await page.keyboard.press('ArrowUp');
    expect(await focusedLabel()).toBe('Oynat / Duraklat');
    await page.keyboard.press('ArrowRight');
    expect(await focusedLabel()).toBe('10 sn ileri');
    const before = await video((v) => v.currentTime);
    await page.keyboard.press('Enter');
    expect(await video((v) => v.currentTime)).toBeGreaterThanOrEqual(before + 9);
  });

  it('goes to the place on the timeline that is pressed, or that a held press is moved to', async () => {
    await open('video.html');
    await openPlayer();
    await video((v) => v.pause());
    // What some video sites do with any click they hear of.
    await page.evaluate(() => {
      const seen: string[] = ((window as any).heard = []);
      for (const name of ['pointerdown', 'mousedown', 'mouseup', 'click']) document.addEventListener(name, () => seen.push(name));
    });
    const line = (await page.locator('#tvb-ui .progress').boundingBox())!;
    const at = (share: number) => line.x + line.width * share;
    // A little above the thin line still counts: the pointer is held in the air.
    const y = line.y - 10;
    const time = () => video((v) => v.currentTime);

    await page.mouse.move(at(0.25), y);
    expect(await page.locator('#tvb-ui .peek').textContent()).toBe('0:30');
    expect(await time()).toBeLessThan(10);
    await page.mouse.down();
    await page.mouse.up();
    expect(await time()).toBeCloseTo(30, 0);

    // Held down and moved: the film goes there once, when the press ends, also from beside the line.
    await page.mouse.down();
    await page.mouse.move(at(0.5), y - 200, { steps: 4 });
    expect(await time()).toBeCloseTo(30, 0);
    expect(await page.locator('#tvb-ui .timeline span').first().textContent()).toBe('1:00');
    await page.mouse.up();
    expect(await time()).toBeCloseTo(60, 0);
    await page.mouse.move(at(0.9), y - 200);
    expect(await time()).toBeCloseTo(60, 0);

    expect(await page.evaluate(() => (window as any).heard)).toEqual([]);
    expect(await video((v) => v.paused)).toBe(true);
  });

  it('offers itself when a video starts, and OK accepts', async () => {
    await open('video.html');
    await videoReady();
    await video((v) => v.play());
    await expect.poll(() => toast().textContent()).toContain('Video bulundu');
    await page.keyboard.press('Enter');
    await expect.poll(() => video((v) => v.style.position)).toBe('fixed');
  });

  it('follows an embedded player to its own address and works there', async () => {
    await open(`iframe.html?page=video&peer=${encodeURIComponent(peer)}`);
    await remote(RED);
    await press(/^Video( \(\d+\))?$/);
    await press(`Oynatıcının kendi sayfasını aç: ${new URL(peer).host}`);
    await page.waitForURL(`${peer}/video.html`);
    await ready();
    await openPlayer();
    expect(await video((v) => v.style.position)).toBe('fixed');
  });

  const embedded = async () => {
    await open(`iframe.html?page=video&peer=${encodeURIComponent(peer)}`);
    await remote(RED);
    await press(/^Video( \(\d+\))?$/);
    await press(`Oynatıcıyı tam ekran yap: ${new URL(peer).host}`);
  };
  it('does not start a video on an ordinary page', async () => {
    await open('video.html');
    await videoReady();
    await page.waitForTimeout(1_500);
    expect(await video((v) => v.paused)).toBe(true);
  });

  it('takes the play button of an embedded player to its page, where our player starts by itself', async () => {
    await open(`iframe.html?page=video&peer=${encodeURIComponent(peer)}`);
    const fab = page.locator('#tvb-ui .fab');
    await expect.poll(() => fab.isVisible()).toBe(true);
    await fab.click();
    await page.waitForURL(`${peer}/video.html`);
    await ready();
    expect(await toast().textContent()).toContain("Oynat'a basın");
    // Nobody presses play on that page: the video starts and our player takes it.
    await expect.poll(() => video((v) => v.style.position)).toBe('fixed');
    expect(await video((v) => v.paused)).toBe(false);
    // Back closes our player and leads to the page the viewer came from, not to the site's player on its own.
    await remote(BACK);
    await page.waitForURL(/iframe\.html/);
    await ready();
    expect(await page.locator('#tvb-ui').getAttribute('data-playing')).toBeNull();
  });

  it('stays on the page of an embedded player whose video the site takes away', async () => {
    await open(`iframe.html?page=video&peer=${encodeURIComponent(peer)}`);
    await expect.poll(() => page.locator('#tvb-ui .fab').isVisible()).toBe(true);
    await page.locator('#tvb-ui .fab').click();
    await page.waitForURL(`${peer}/video.html`);
    await expect.poll(() => video((v) => v.style.position)).toBe('fixed');
    await page.locator('video').evaluate((v) => v.remove());
    await expect.poll(() => page.locator('#tvb-ui').getAttribute('data-playing')).toBeNull();
    expect(page.url()).toBe(`${peer}/video.html`);
  });

  it('takes the site out of its own full screen, when it opens and when it closes', async () => {
    await open('video.html');
    await videoReady();
    const fullScreen = () => page.evaluate(() => document.fullscreenElement !== null);
    const enterOwn = async () => {
      await page.evaluate(() => addEventListener('keydown', () => void document.querySelector('video')!.parentElement!.requestFullscreen(), { once: true, capture: true }));
      await page.keyboard.press('x');
      await expect.poll(fullScreen).toBe(true);
    };
    await enterOwn();
    await video((v) => v.play());
    await expect.poll(() => toast().textContent()).toContain('Video bulundu');
    await page.keyboard.press('Enter');
    await expect.poll(() => video((v) => v.style.position)).toBe('fixed');
    await expect.poll(fullScreen).toBe(false);
    // A player that goes full screen under ours is brought back as well.
    await page.evaluate(() => void document.querySelector('video')!.parentElement!.requestFullscreen());
    await expect.poll(fullScreen).toBe(true);
    await remote(BACK);
    expect(await video((v) => v.style.position)).toBe('');
    await expect.poll(fullScreen).toBe(false);
  });

  const frameBox = () => page.locator('iframe').boundingBox();
  const fullScreen = { x: 0, y: 0, width: 1280, height: 720 };

  it('fills the screen with an embedded player without leaving the page', async () => {
    await embedded();
    expect(await frameBox()).toEqual(fullScreen);
    expect(await page.locator('h2').evaluate((element) => getComputedStyle(element).visibility)).toBe('hidden');
    expect(await page.locator('#tvb-ui .fab').isVisible()).toBe(false);
    expect(page.url()).toContain(`${origin}/iframe.html`);

    await remote(BACK);
    expect(await frameBox()).toMatchObject({ width: 804, height: 464 });
    expect(await page.locator('iframe').evaluate((element) => element.style.cssText)).toBe('');
    expect(page.url()).toContain(`${origin}/iframe.html`);
  });

  it('keeps Back working after a click inside the embedded player', async () => {
    await embedded();
    await page.mouse.click(640, 360);
    await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('BODY');
    await remote(BACK);
    await expect.poll(async () => (await frameBox())!.width).toBe(804);
  });

  it('leaves the full screen with its own button', async () => {
    await embedded();
    await press('Tam ekrandan çık');
    expect((await frameBox())!.width).toBe(804);
  });

  it('plays a stream address the page requested, and cleans up', async () => {
    await open('hls.html');
    await remote(RED);
    await press(/^Video( \(\d+\))?$/);
    await page.locator('#tvb-ui').getByRole('button', { name: /^Adresi oynat: sample\.m3u8/ }).click();
    expect(await page.locator('video').count()).toBe(2);
    await remote(BACK);
    expect(await page.locator('video').count()).toBe(1);
  });
});

describe('remote and menu', () => {
  it('opens on a long OK, closes on Back, and Back then leaves the page', async () => {
    await open('index.html');
    await page.click('a[href="timing.html"]');
    await ready();
    await page.keyboard.down('Enter');
    await expect.poll(() => menu().isVisible()).toBe(true);
    // The key is still down: its repeats must not press the newly focused button.
    await page.keyboard.down('Enter');
    await page.keyboard.up('Enter');
    expect(page.url()).toBe(`${origin}/timing.html`);
    await remote(BACK);
    expect(await menu().isVisible()).toBe(false);
    await remote(BACK);
    await page.waitForURL(`${origin}/index.html`);
  });

  it('opens when the pointer reaches the top and closes when it leaves', async () => {
    await open('timing.html');
    await page.mouse.move(600, 2);
    expect(await menu().isVisible()).toBe(true);
    await page.mouse.move(600, 600);
    expect(await menu().isVisible()).toBe(false);
  });

  it('opens an address typed into the menu', async () => {
    await open('timing.html');
    await remote(RED);
    await page.locator('#tvb-ui input').fill(`${origin}/csp.html`);
    await page.locator('#tvb-ui input').press('Enter');
    await page.waitForURL(`${origin}/csp.html`);
  });

  it('returns to the first page with the home button', async () => {
    await open('index.html');
    // An app starts on its start page with nothing before it; a test tab has a blank entry there.
    const session = await page.context().newCDPSession(page);
    await session.send('Page.resetNavigationHistory');
    await page.click('a[href="timing.html"]');
    await ready();
    await page.click('a[href="index.html"]');
    await ready();
    await page.click('a[href="csp.html"]');
    await ready();
    await remote(RED);
    await press('Ana sayfa');
    await page.waitForURL(`${origin}/index.html`);
    expect(await page.evaluate(() => (window as any).navigation.currentEntry.index)).toBe(0);
  });

  it('moves between links with the arrows and follows one with OK', async () => {
    await open('index.html');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect(await focusedLabel()).toContain('Sıkı CSP');
    await page.keyboard.press('Enter');
    await page.waitForURL(`${origin}/csp.html`);
  });
});

describe('video button', () => {
  const fab = () => page.locator('#tvb-ui .fab');

  it('appears for a video and opens the TV player', async () => {
    await open('video.html');
    await videoReady();
    await expect.poll(() => fab().isVisible()).toBe(true);
    await fab().click();
    expect(await video((v) => v.style.position)).toBe('fixed');
    expect(await fab().isVisible()).toBe(false);
  });

  it('answers to the green key, and takes its own offer off the screen', async () => {
    await open('video.html');
    await videoReady();
    await video((v) => v.play());
    await expect.poll(() => toast().isVisible()).toBe(true);
    await expect.poll(() => fab().isVisible()).toBe(true);
    await remote(404);
    expect(await video((v) => v.style.position)).toBe('fixed');
    expect(await toast().isVisible()).toBe(false);
  });

  it('stays away from a page without video', async () => {
    await open('timing.html');
    expect(await fab().isVisible()).toBe(false);
  });
});

/** The NetCast object of an app of trust level "netcast", with what it is asked about the keyboard. */
async function fakeNetCast(): Promise<void> {
  await page.addInitScript(() => {
    (window as any).NetCast = { netCastSystemKeyboardVisible: (on: boolean) => ((window as any).keyboardAsked ??= []).push(on) };
  });
}
const keyboardAsked = () => page.evaluate(() => (window as any).keyboardAsked);

describe('the TV keyboard', () => {
  it('is asked for by the start screen', async () => {
    await newPage();
    await fakeNetCast();
    await page.goto(HOME);
    expect(await keyboardAsked()).toEqual([true]);
  });

  it('is asked for on every site, and the page works without the NetCast object', async () => {
    await newPage();
    await fakeNetCast();
    await injectLikeWebOS(page, SCRIPT);
    await page.goto(`${origin}/timing.html`);
    await ready();
    expect(await keyboardAsked()).toEqual([true]);
    await page.context().close();
    await open('timing.html');
    expect(await page.evaluate(() => 'NetCast' in window)).toBe(false);
  });
});

describe('a site', () => {
  it('has the dark menu, and the address bar searches with Google', async () => {
    await open('timing.html');
    expect(await page.locator('#tvb-ui').getAttribute('data-theme')).toBe('dark');
    await page.route('https://www.google.com/**', (route) => route.fulfill({ body: 'results' }));
    await remote(RED);
    await page.locator('#tvb-ui input').fill('iki kelime');
    await page.locator('#tvb-ui input').press('Enter');
    await page.waitForURL('https://www.google.com/search?q=iki%20kelime');
  });

  it('opens the menu with a held OK, for a remote without coloured keys', async () => {
    await open('timing.html');
    expect(await menu().isVisible()).toBe(false);
    await page.keyboard.down('Enter');
    await expect.poll(() => menu().isVisible()).toBe(true);
    await page.keyboard.up('Enter');
    expect(await menu().isVisible()).toBe(true);
  });

  it('OK in the menu address box brings up the keyboard first; once typed, it goes', async () => {
    await open('timing.html');
    await remote(RED);
    await page.locator('#tvb-ui input').focus();
    await page.evaluate(() => {
      (window as any).seen = [];
      for (const type of ['focusout', 'focusin']) window.addEventListener(type, () => (window as any).seen.push(type), true);
    });
    await page.locator('#tvb-ui input').press('Enter');
    expect(await page.evaluate(() => (window as any).seen)).toEqual(['focusout', 'focusin']);
    expect(page.url()).toBe(`${origin}/timing.html`);
    await page.route(`${other}/**`, (route) => route.fulfill({ body: 'there', contentType: 'text/html' }));
    await page.locator('#tvb-ui input').fill(`${other}/timing.html`);
    await page.locator('#tvb-ui input').press('Enter');
    await page.waitForURL(`${other}/timing.html`);
  });

  it("leaves OK to the site's own text box once something was typed", async () => {
    await open('timing.html');
    await page.evaluate(() => {
      const input = document.createElement('input');
      document.body.append(input);
      input.focus();
      (window as any).enters = 0;
      input.addEventListener('keydown', (event) => event.key === 'Enter' && (window as any).enters++);
    });
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as any).enters)).toBe(0);
    await page.keyboard.type('abc');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as any).enters)).toBe(1);
  });

  it('has no button to add itself to the start screen', async () => {
    await open('timing.html');
    await remote(RED);
    expect(await page.locator('#tvb-ui').getByRole('button', { name: 'Ana ekrana ekle' }).count()).toBe(0);
  });
});

const relaunch = (params: object) => page.evaluate((value) => (window as any).relaunch(value), params);

describe('a link sent to the TV', () => {
  it('opens once when the app is launched with it', async () => {
    await newPage();
    await fakeSystem({ target: `${origin}/timing.html` });
    await page.goto(HOME);
    await page.waitForURL(`${origin}/timing.html`);
    await page.waitForLoadState('load');
    await page.goBack();
    // The TV may rebuild the start screen on the way back; the link must stay used.
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(500);
    expect(page.url()).toBe(HOME);
  });

  it('opens while the start screen is up', async () => {
    await newPage();
    await fakeSystem({});
    await page.goto(HOME);
    await relaunch({ target: `${origin}/timing.html` });
    await page.waitForURL(`${origin}/timing.html`);
  });

  it('drops the sending browser’s verification token on both launch and relaunch', async () => {
    await newPage();
    await fakeSystem({ target: `${origin}/timing.html?__cf_chl_tk=phone&film=a%20b` });
    await injectLikeWebOS(page, SCRIPT);
    await page.goto(HOME);
    await page.waitForURL(`${origin}/timing.html?film=a%20b`);
    await ready();
    await relaunch({ target: `${other}/timing.html?__cf_chl_rt_tk=phone#part` });
    await page.waitForURL(`${other}/timing.html#part`);
  });

  it('replaces another site, past the redirect guard', async () => {
    await newPage();
    await fakeSystem();
    await injectLikeWebOS(page, SCRIPT);
    await page.goto(`${origin}/popup.html`);
    await ready();
    await relaunch({ target: `${other}/timing.html` });
    await page.waitForURL(`${other}/timing.html`);
  });

  it('also arrives where the app has no webOSSystem', async () => {
    const send = (name: string, detail: object) =>
      page.evaluate(([event, params]) => document.dispatchEvent(new CustomEvent(event as string, { detail: params })), [name, detail] as const);
    // Sent with the launch.
    await newPage();
    await page.addInitScript((target) => {
      document.addEventListener('readystatechange', () => {
        if (document.readyState === 'complete') document.dispatchEvent(new CustomEvent('webOSLaunch', { detail: { target } }));
      });
    }, `${origin}/timing.html`);
    await page.goto(HOME);
    await page.waitForURL(`${origin}/timing.html`);
    await page.context().close();
    // Sent while a site is up.
    await open('popup.html');
    await send('webOSRelaunch', { target: `${other}/timing.html` });
    await page.waitForURL(`${other}/timing.html`);
  });

  it('opens once when a "netcast" app is launched with it', async () => {
    await newPage();
    await page.addInitScript((target) => {
      (window as any).NetCast = { netCastLaunchParams: () => JSON.stringify({ displayAffinity: 0, target }) };
    }, `${origin}/timing.html`);
    await page.goto(HOME);
    await page.waitForURL(`${origin}/timing.html`);
    await page.waitForLoadState('load');
    await page.goBack();
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(500);
    expect(page.url()).toBe(HOME);
  });

  it('ignores what is not a web address', async () => {
    await open('popup.html', true);
    await relaunch({ target: 'javascript:document.title="ran"' });
    await relaunch({});
    await page.waitForTimeout(300);
    expect(page.url()).toBe(`${origin}/popup.html`);
    expect(await page.title()).not.toBe('ran');
  });
});

describe('start screen', () => {
  async function home(): Promise<void> {
    await newPage();
    await fakeSystem();
    await page.goto(HOME);
  }
  const tiles = () => page.locator('#favourites .open');
  const inDialog = (name: string) => page.locator('#dialog').getByRole('button', { name, exact: true });

  it('keeps sites, renames, reorders and removes them', async () => {
    await home();
    await page.fill('#address', 'example.com/?__cf_chl_tk=temporary');
    await page.click('#add-favourite');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tvb:sites')!)[0].url)).toBe('https://example.com/');
    await page.getByRole('button', { name: 'Site ekle' }).click();
    await page.fill('#site-url', 'example.org');
    await page.fill('#site-name', 'Filmler');
    await inDialog('Ekle').click();
    expect(await tiles().locator('.name').allTextContents()).toEqual(['example.com', 'Filmler']);
    await page.reload();
    expect(await tiles().count()).toBe(2);

    await page.getByRole('button', { name: 'Düzenle' }).click();
    await page.getByRole('button', { name: 'Filmler düzenle' }).click();
    await inDialog('Sola taşı').click();
    expect(await tiles().locator('.name').allTextContents()).toEqual(['Filmler', 'example.com']);
    await page.getByRole('button', { name: 'Filmler düzenle' }).click();
    await inDialog('Kaldır').click();
    await page.getByRole('button', { name: 'example.com düzenle' }).click();
    await inDialog('Kaldır').click();
    expect(await tiles().count()).toBe(0);
  });

  it('keeps the favourites of the first version', async () => {
    await home();
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('tvb:favourites', JSON.stringify(['https://example.com/']));
    });
    await page.reload();
    expect(await tiles().textContent()).toBe('example.com');
  });

  it('applies the theme chosen in settings', async () => {
    await home();
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: 'Açık' }).click();
    await page.getByRole('group', { name: 'Renk' }).getByRole('button', { name: 'Okyanus' }).click();
    expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
    await remote(BACK);
    expect(await page.locator('#home').isVisible()).toBe(true);
    await page.reload();
    expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
  });

  it('keeps the header at the top while the screen scrolls, and gives it a background only then', async () => {
    await home();
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    const header = () =>
      page.evaluate(() => {
        const node = document.querySelector('header')!;
        const box = node.getBoundingClientRect();
        return { top: Math.round(box.top), left: Math.round(box.left), width: Math.round(box.width), stuck: node.classList.contains('stuck'), view: innerWidth };
      });
    const before = await header();
    expect(before.stuck).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect.poll(async () => (await header()).stuck).toBe(true);
    const after = await header();
    // On top, across the whole width, the buttons still where they were.
    expect(after).toMatchObject({ top: 0, left: 0, width: after.view });
    const buttons = await page.locator('header button:visible').evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(buttons).size).toBe(1);
    // Something to put the remote on, far down, comes into view below the header and not under it.
    await page.evaluate(() => scrollTo(0, 0));
    const last = page.locator('#options button').last();
    await last.focus();
    const room = await last.evaluate((node) => node.getBoundingClientRect().top - document.querySelector('header')!.getBoundingClientRect().bottom);
    expect(room).toBeGreaterThanOrEqual(0);
    await page.evaluate(() => scrollTo(0, 0));
    await expect.poll(async () => (await header()).stuck).toBe(false);
  });

  it('offers only what the start screen can use', async () => {
    await home();
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    const groups = await page.locator('#options [role="group"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
    expect(groups).toEqual(['Tema', 'Renk', 'Dil', 'Arama motoru', 'Son açılanlar', 'Geçmişi kaydet']);
    expect(await page.locator('#options').textContent()).toContain('her sitede açıktır');
  });

  it('OK on the empty address box brings up the keyboard; once typed, it goes', async () => {
    await home();
    await page.focus('#address');
    await page.evaluate(() => {
      (window as any).seen = [];
      for (const type of ['focusout', 'focusin', 'submit']) window.addEventListener(type, () => (window as any).seen.push(type), true);
    });
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => (window as any).seen)).toEqual(['focusout', 'focusin']);
    expect(page.url()).toBe(HOME);
    await page.fill('#address', `${origin}/timing.html`);
    await page.keyboard.press('Enter');
    await page.waitForURL(`${origin}/timing.html`);
  });

  it('OK in an empty box of the site dialog brings up the keyboard instead of adding', async () => {
    await home();
    await page.getByRole('button', { name: 'Site ekle' }).click();
    await page.focus('#site-url');
    await page.keyboard.press('Enter');
    expect(await page.locator('#dialog-notice').textContent()).toBe('');
    expect(await page.locator('#dialog').isVisible()).toBe(true);
    await page.fill('#site-url', 'example.org');
    await page.keyboard.press('Enter');
    expect(await tiles().count()).toBe(1);
  });

  it('the arrows reach every button of the site dialog', async () => {
    await home();
    await page.getByRole('button', { name: 'Site ekle' }).click();
    const focused = () => page.evaluate(() => document.activeElement!.id || document.activeElement!.textContent);
    expect(await focused()).toBe('site-url');
    const seen: (string | null)[] = [];
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowUp']) {
      await page.keyboard.press(key);
      seen.push(await focused());
    }
    expect(seen).toEqual(['Ekle', 'Vazgeç', 'Vazgeç', 'Ekle', 'Vazgeç', 'site-url', 'site-name']);
    await page.locator('#dialog .cancel').focus();
    await page.keyboard.press('Enter');
    expect(await page.locator('#dialog').isVisible()).toBe(false);
  });

  it('opens the chosen start page once', async () => {
    await home();
    await page.evaluate((url) => localStorage.setItem('tvb:settings', JSON.stringify({ startPage: url })), `${origin}/timing.html`);
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await page.waitForURL(`${origin}/timing.html`);
    await page.waitForLoadState('load');
    await page.evaluate(() => history.back());
    await page.waitForSelector('#favourites');
    expect(page.url()).toBe(HOME);
  });

  it('is usable with the remote, and Back leaves for the TV home screen', async () => {
    await home();
    await page.fill('#address', 'abc');
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Git');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement?.className)).toContain('add');
    await remote(BACK);
    expect(await page.evaluate(() => (window as any).wentBack)).toBe(true);
  });
});

describe('history', () => {
  /** webOS keeps the launch parameters for the whole app, so they outlast a page and reach the sites. */
  let launchParams = '';
  const reported = () => JSON.parse(launchParams).tvb.log.length as number;

  async function app(locale = 'tr-TR'): Promise<void> {
    await newPage(locale);
    launchParams = JSON.stringify({ displayAffinity: 0 });
    await page.context().route('http://launch.test/lp', async (route) => {
      const request = route.request();
      if (request.method() === 'POST') launchParams = request.postData() ?? '';
      await route.fulfill({ body: launchParams, headers: { 'access-control-allow-origin': '*', 'content-type': 'text/plain' } });
    });
    await page.addInitScript(() => {
      const call = (method: string, body?: string) => {
        const request = new XMLHttpRequest();
        request.open(method, 'http://launch.test/lp', false);
        request.send(body);
        return request.responseText;
      };
      (window as any).webOSSystem = {
        platformBack() {},
        get launchParams() {
          return call('GET');
        },
        set launchParams(value: string) {
          call('POST', String(value));
        },
      };
    });
    await page.route(/^https:/, (route) => route.abort());
    await injectLikeWebOS(page, SCRIPT);
    await page.goto(HOME);
    await expect.poll(() => launchParams).toContain('"key"');
  }

  const visitSite = async (url: string, count: number) => {
    await page.goto(url);
    await ready();
    await expect.poll(reported).toBe(count);
  };
  const seed = async (visits: { url: string; title: string; at: number; icon?: string }[]) => {
    await page.evaluate((items) => localStorage.setItem('tvb:history', JSON.stringify(items)), visits);
    await page.reload();
  };
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('tvb:history') ?? '[]') as { url: string; icon?: string }[]);
  const openHistory = () => page.getByRole('button', { name: 'Geçmiş', exact: true }).click();
  const entries = () => page.locator('#history-list .entry');
  const MINUTE = 60_000;
  const sample = () => {
    const now = Date.now();
    return [
      { url: 'https://a.test/', title: 'A', at: now - 10 * MINUTE },
      { url: 'https://b.test/', title: 'B', at: now - 180 * MINUTE },
      { url: 'https://c.test/', title: 'C', at: now - 30 * 60 * MINUTE },
    ];
  };

  it('collects what sites report, sealed, and lists it newest first', async () => {
    await app();
    await visitSite(`${origin}/timing.html`, 1);
    await visitSite(`${other}/popup.html`, 2);
    // Another page can read this text, so it must say nothing of where the viewer has been.
    expect(launchParams).not.toMatch(/timing|popup|Zamanlama|Popup/);

    await page.goto(HOME);
    await expect.poll(() => reported()).toBe(0);
    expect(JSON.parse(launchParams).displayAffinity).toBe(0);
    expect(await page.locator('#recent .chip .name').allTextContents()).toEqual(['Popup ve yönlendirme', 'Zamanlama']);

    await openHistory();
    expect(await page.locator('#history-list .day').allTextContents()).toEqual(['Bugün']);
    expect(await page.locator('#history-list .entry .title').allTextContents()).toEqual(['Popup ve yönlendirme', 'Zamanlama']);
    expect(await entries().last().locator('.where').textContent()).toBe(`${new URL(origin).host}/timing.html`);
    await entries().last().click();
    await page.waitForURL(`${origin}/timing.html`);
  });

  it('records the destination once, without the check or its temporary address', async () => {
    await app();
    await page.goto(`${origin}/challenge.html?__cf_chl_tk=temporary`);
    await ready();
    await page.evaluate(() => location.replace('/timing.html?film=a%20b&__cf_chl_rt_tk=temporary#part'));
    await page.waitForURL(/timing\.html/);
    await ready();
    await expect.poll(reported).toBe(1);
    await page.goto(HOME);
    await expect.poll(reported).toBe(0);
    expect((await stored()).map((entry) => entry.url)).toEqual([`${origin}/timing.html?film=a%20b#part`]);
  });

  describe('the icons of sites', () => {
    const iconOf = (locator: ReturnType<Page['locator']>) =>
      locator.locator('img.favicon').evaluate((image: HTMLImageElement) => ({ src: image.src, loaded: image.complete && image.naturalWidth > 0 }));
    const showsIcon = (locator: ReturnType<Page['locator']>) => expect.poll(() => locator.evaluate((node) => node.classList.contains('has-icon'))).toBe(true);

    it('are the ones the site names for itself, in history, among the recent sites and on its tile', async () => {
      await app();
      await page.evaluate((url) => localStorage.setItem('tvb:sites', JSON.stringify([{ url, name: 'Ikonlu' }, { url: 'https://hic.test/', name: 'Hiç' }])), `${origin}/favicon.html`);
      await visitSite(`${origin}/favicon.html`, 1);
      // What the page reports is sealed, and the icon is among it: the smallest that is big enough for a tile.
      expect(launchParams).not.toContain('fav.svg');
      await page.goto(HOME);
      await expect.poll(() => reported()).toBe(0);
      expect((await stored())[0]).toMatchObject({ icon: `${origin}/fav.svg` });

      const tile = page.locator('.tiles .open', { hasText: 'Ikonlu' });
      await showsIcon(tile);
      await expect.poll(() => iconOf(tile)).toEqual({ src: `${origin}/fav.svg`, loaded: true });
      // A site with no icon anywhere has the letter it always had.
      await expect.poll(() => page.locator('.tiles .open', { hasText: 'Hiç' }).locator('img').count()).toBe(0);

      const chip = page.locator('#recent .chip').first();
      await showsIcon(chip);
      expect((await iconOf(chip)).src).toBe(`${origin}/fav.svg`);

      await openHistory();
      await showsIcon(entries().first());
      await expect.poll(() => iconOf(entries().first())).toEqual({ src: `${origin}/fav.svg`, loaded: true });
    });

    it('make way for the letter when they cannot be loaded', async () => {
      await app();
      const url = 'https://a.test/';
      await seed([{ url, title: 'Alfa', at: Date.now(), icon: `${origin}/yok.svg` }]);
      await openHistory();
      await expect.poll(() => entries().first().locator('img').count()).toBe(0);
      expect(await entries().first().evaluate((node) => node.classList.contains('has-icon'))).toBe(false);
      expect(await entries().first().evaluate((node) => (node as HTMLElement).dataset.initial)).toBe('A');
    });

    it('are looked for at the root of a site when none is known, or the known one is gone', async () => {
      await app();
      // (Playwright cannot answer for /favicon.ico, the last place looked at; the unit tests cover the order.)
      const asked: string[] = [];
      await page.route('https://hazir.test/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        asked.push(path);
        if (path !== '/apple-touch-icon.png') return route.fulfill({ status: 404, body: '' });
        return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64"/></svg>' });
      });
      // A site on the start screen that was never visited, and a page whose icon has since gone.
      await page.evaluate(() => localStorage.setItem('tvb:sites', JSON.stringify([{ url: 'https://hazir.test/', name: 'Hazır' }])));
      await seed([{ url: 'https://hazir.test/yazi', title: 'Yazı', at: Date.now(), icon: 'https://hazir.test/eski.png' }]);
      const tile = page.locator('.tiles .open', { hasText: 'Hazır' });
      const found = { src: 'https://hazir.test/apple-touch-icon.png', loaded: true };
      await showsIcon(tile);
      await expect.poll(() => iconOf(tile)).toEqual(found);
      const chip = page.locator('#recent .chip').first();
      await showsIcon(chip);
      await expect.poll(() => iconOf(chip)).toEqual(found);
      // Entering the edit mode draws the tiles again: what did not answer is not asked again.
      const before = asked.filter((path) => path === '/eski.png').length;
      await page.locator('#edit').click();
      await showsIcon(page.locator('.tiles .open').first());
      expect(asked.filter((path) => path === '/eski.png')).toHaveLength(before);
    });

    it('are the biggest a site has, never blown up, and a letter where there is only a tiny one', async () => {
      await app();
      const png: Record<number, string> = {
        16: 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAADklEQVR42mNYtYqBFAQA/j8VQSvFuWMAAAAASUVORK5CYII=',
        32: 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgAQAAAABbAUdZAAAAD0lEQVR42mNYBQQMg5cAAJImVQH6K/hYAAAAAElFTkSuQmCC',
        96: 'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAADK40qVAAAAFklEQVR42mNYhQQYRjmjnFHOKGf4cAAiJ/0fDtrzMgAAAABJRU5ErkJggg==',
      };
      const bodies: Record<string, string> = {
        'https://iki.test/i.png': png[32]!, 'https://iki.test/apple-touch-icon.png': png[96]!, 'https://orta.test/i.png': png[32]!, 'https://minik.test/i.png': png[16]!,
      };
      await page.route(/^https:\/\/(iki|orta|minik)\.test\//, (route) => {
        const body = bodies[route.request().url()];
        return body ? route.fulfill({ contentType: 'image/png', body: Buffer.from(body, 'base64') }) : route.fulfill({ status: 404, body: '' });
      });
      await page.evaluate(() => localStorage.setItem('tvb:sites', JSON.stringify(['iki', 'orta', 'minik'].map((name) => ({ url: `https://${name}.test/`, name, icon: `https://${name}.test/i.png` })))));
      await page.reload();
      const tile = (name: string) => page.locator('.tiles .open', { hasText: name });
      /** How wide the picture itself is drawn, in the pixels of the screen. */
      const drawn = (name: string) =>
        tile(name).locator('img.favicon').evaluate((image) => Math.round((image.clientWidth - 2 * parseFloat(getComputedStyle(image).paddingLeft)) * devicePixelRatio));
      const plate = (name: string) => tile(name).locator('img.favicon').evaluate((image) => Math.round(image.clientWidth));
      const check = async () => {
        await expect.poll(() => iconOf(tile('iki'))).toEqual({ src: 'https://iki.test/apple-touch-icon.png', loaded: true });
        expect(await drawn('iki')).toBeGreaterThan(32);
        await expect.poll(() => iconOf(tile('orta'))).toEqual({ src: 'https://orta.test/i.png', loaded: true });
        expect(await drawn('orta')).toBeLessThanOrEqual(32);
        expect(await plate('orta')).toBe(await plate('iki'));
        await expect.poll(() => tile('minik').locator('img').count()).toBe(0);
        expect(await tile('minik').evaluate((node) => node.classList.contains('has-icon'))).toBe(false);
      };
      await check();
      // Drawn again, they are there at once.
      await page.locator('#edit').click();
      expect(await tile('iki').evaluate((node) => node.classList.contains('has-icon'))).toBe(true);
      await check();
    });

    it('are taken from what was reported before the history was turned off, and are no history', async () => {
      await app();
      await page.evaluate((url) => {
        localStorage.setItem('tvb:sites', JSON.stringify([{ url, name: 'Ikonlu' }]));
        localStorage.setItem('tvb:settings', JSON.stringify({ recordHistory: false }));
      }, `${origin}/favicon.html`);
      await visitSite(`${origin}/favicon.html`, 1);
      await page.goto(HOME);
      await expect.poll(() => reported()).toBe(0);
      expect(await stored()).toEqual([]);
      await showsIcon(page.locator('.tiles .open', { hasText: 'Ikonlu' }));
    });
  });

  it('keeps the history after the app is closed and opened again', async () => {
    await app();
    await visitSite(`${origin}/timing.html`, 1);
    await page.goto(HOME);
    await expect.poll(() => reported()).toBe(0);
    // A new run of the app: the launch parameters start over, the start screen's storage stays.
    launchParams = JSON.stringify({ displayAffinity: 0 });
    await page.reload();
    await openHistory();
    expect(await page.locator('#history-list .entry .title').allTextContents()).toEqual(['Zamanlama']);
  });

  it('ignores messages that nobody sealed for it', async () => {
    await app();
    const params = JSON.parse(launchParams);
    launchParams = JSON.stringify({ ...params, tvb: { ...params.tvb, log: ['garbage', 'QUJD', 'A'.repeat(300)] } });
    await page.reload();
    await expect.poll(() => reported()).toBe(0);
    await openHistory();
    expect(await page.locator('#history-list .empty').textContent()).toContain('Henüz geçmiş yok');
  });

  it('records nothing while recording is off, and pages leave no message', async () => {
    await app();
    await page.evaluate(() => localStorage.setItem('tvb:settings', JSON.stringify({ recordHistory: false })));
    await page.reload();
    await expect.poll(() => JSON.parse(launchParams).tvb.look.recordHistory).toBe(false);
    await page.goto(`${origin}/timing.html`);
    await ready();
    // Past the second report as well, which waits for the title to settle.
    await page.waitForTimeout(4600);
    expect(reported()).toBe(0);
    await page.goto(HOME);
    await openHistory();
    expect(await page.locator('#history-list .empty').textContent()).toContain('kapalı');
  });

  it('turns recording off in the settings', async () => {
    await app();
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    await page.getByRole('group', { name: 'Geçmişi kaydet' }).getByRole('button', { name: 'Kapalı' }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('tvb:settings')!).recordHistory)).toBe(false);
  });

  it('reports the page of a single-page site again when its address changes', async () => {
    await app();
    await visitSite(`${origin}/timing.html`, 1);
    await page.evaluate(() => history.pushState(null, '', '/timing.html?kisim=2'));
    // The page waits a moment for the address to settle before it reports.
    await expect.poll(reported, { timeout: 5_000 }).toBe(2);
  });

  it('lists a day at a time and removes one page', async () => {
    await app();
    await seed(sample());
    await openHistory();
    // Which day each falls on depends on the time of day the test runs at.
    const days = await page.locator('#history-list .day').allTextContents();
    expect(days.length).toBeGreaterThanOrEqual(2);
    expect(['Bugün', 'Dün']).toContain(days[0]);
    expect(await page.locator('#history-list .entry .title').allTextContents()).toEqual(['A', 'B', 'C']);
    await page.getByRole('button', { name: 'Geçmişten kaldır: B' }).click();
    expect(await page.locator('#history-list .entry .title').allTextContents()).toEqual(['A', 'C']);
    expect((await stored()).map((visit) => visit.url)).toEqual(['https://a.test/', 'https://c.test/']);
    // Focus stays where the removed page was, so several can be removed in a row.
    expect(await page.evaluate(() => document.activeElement?.querySelector('.title')?.textContent)).toBe('C');
  });

  it('shows the first fifty and the rest on request', async () => {
    await app();
    const now = Date.now();
    await seed(Array.from({ length: 120 }, (_, index) => ({ url: `https://s${index}.test/`, title: `Sayfa ${index}`, at: now - index * MINUTE })));
    await openHistory();
    expect(await entries().count()).toBe(50);
    await page.getByRole('button', { name: 'Daha fazla göster (70)' }).click();
    expect(await entries().count()).toBe(100);
    expect(await page.evaluate(() => document.activeElement?.querySelector('.title')?.textContent)).toBe('Sayfa 50');
  });

  describe('the language', () => {
    const lang = () => page.evaluate(() => document.documentElement.lang);
    const focusedText = () => page.evaluate(() => document.activeElement?.textContent);
    const shown = (locator: ReturnType<Page['locator']>) => expect.poll(() => locator.isVisible()).toBe(true);
    const textOf = (locator: ReturnType<Page['locator']>) => expect.poll(() => locator.innerText());
    /** Everything a viewer can read on a screen: its text, its labels and the hints in its fields. */
    const readable = () =>
      page.evaluate(() => {
        const labels = [...document.querySelectorAll<HTMLElement>('[aria-label], [placeholder]')]
          .filter((node) => !node.closest('[hidden]'))
          .map((node) => node.getAttribute('aria-label') ?? node.getAttribute('placeholder') ?? '');
        return [document.body.innerText, ...labels].join('\n');
      });
    const TURKISH = /[çğıöşüÇĞİÖŞÜ]|\b(Ayarlar|Geçmiş|Ana ekran|Düzenle|Vazgeç|Kaydet|Tema|Renk|Göster|Gizle|Açık|Kapalı|Temizle|Silinecek|Bugün|Ekle)\b/;

    it('follows the language of the TV until the viewer chooses one', async () => {
      await app('de-DE');
      expect(await lang()).toBe('de');
      await shown(page.getByRole('button', { name: 'Einstellungen' }));
      await shown(page.getByRole('button', { name: 'Verlauf', exact: true }));
      // A language the app does not have is English.
      await app('ja-JP');
      expect(await lang()).toBe('en');
      await shown(page.getByRole('button', { name: 'Settings' }));
    });

    it('changes everything on screen at once, keeps the pick in focus, and is there next time', async () => {
      await app('en-GB');
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Deutsch', exact: true }).click();
      expect(await lang()).toBe('de');
      await textOf(page.locator('#settings h2')).toBe('Einstellungen');
      await shown(page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'Automatisch' }));
      expect(await focusedText()).toBe('Deutsch');
      // The way back is named for the screen before it, in the new language.
      await textOf(page.locator('#settings .back .label')).toBe('Startseite');
      await page.reload();
      expect(await lang()).toBe('de');
      await shown(page.getByRole('button', { name: 'Einstellungen' }));
      // And back to following the TV.
      await page.getByRole('button', { name: 'Einstellungen' }).click();
      await page.getByRole('group', { name: 'Sprache' }).getByRole('button', { name: 'Automatisch' }).click();
      expect(await lang()).toBe('en');
    });

    it('is the language of the menu on sites too', async () => {
      await app('en-GB');
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('group', { name: 'Language' }).getByRole('button', { name: 'Français', exact: true }).click();
      await page.goto(`${origin}/timing.html`);
      await ready();
      await remote(RED);
      for (const name of ['Retour', 'Plus', 'Blocage : activé']) {
        await shown(page.locator('#tvb-ui').getByRole('button', { name, exact: true }));
      }
    });

    it('leaves no Turkish on any screen in English', async () => {
      await app('en-GB');
      const seen = [await readable()];
      await page.getByRole('button', { name: 'Settings' }).click();
      seen.push(await readable());
      await page.locator('#settings .back').click();
      await page.getByRole('button', { name: 'History', exact: true }).first().click();
      seen.push(await readable());
      await page.locator('#history .back').click();
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByRole('button', { name: 'Clear', exact: true }).click();
      seen.push(await readable());
      // The name of the maker and the names of the languages (each in its own) have letters of their own.
      const own = [AUTHOR, ...Object.values(LANGUAGES)];
      for (const text of seen) {
        const rest = own.reduce((left, name) => left.replaceAll(name, ''), text);
        expect(rest.split('\n').filter((line) => TURKISH.test(line))).toEqual([]);
      }
      expect(seen.join('')).toContain('Clear history');
    });

    it('shows the version and who made the app under About', async () => {
      await app();
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      const about = await page.locator('#options section', { hasText: 'Hakkında' }).innerText();
      expect(about).toContain(appinfo.version);
      expect(about).toContain(AUTHOR);
      expect(about).toContain('Seyir');
    });
  });

  describe('the More menu on sites', () => {
    const more = () => page.locator('#tvb-ui').getByRole('button', { name: 'Daha fazla', exact: true });
    const panel = () => page.locator('#tvb-ui .panel');
    const menu = async (reports = 1) => {
      await visitSite(`${origin}/timing.html`, reports);
      await remote(RED);
      await press('Daha fazla');
    };

    it('keeps the TV browser, adding to the start screen and History behind one button', async () => {
      await app();
      await page.goto(`${origin}/timing.html`);
      await ready();
      await remote(RED);
      expect(await page.locator('#tvb-ui .bar button').allInnerTexts()).not.toContain('TV tarayıcısı');
      await press('Daha fazla');
      expect(await panel().locator('button').allInnerTexts()).toEqual(['TV tarayıcısı', 'Ana ekrana ekle', 'Geçmiş']);
      expect(await focusedLabel()).toBe('TV tarayıcısı');
      // The short list is narrower than the list of videos, which needs room for their titles.
      const widthOfList = () => panel().evaluate((node) => node.getBoundingClientRect().width);
      const short = await widthOfList();
      await press('Video');
      const long = await widthOfList();
      expect(short).toBeLessThan(long * 0.7);
      await press('Daha fazla');
      // Back closes the list first, with the focus back on the button that opened it, and the menu next.
      await remote(BACK);
      expect(await panel().isVisible()).toBe(false);
      expect(await focusedLabel()).toContain('Daha fazla');
      expect(await more().isVisible()).toBe(true);
      await remote(BACK);
      expect(await more().isVisible()).toBe(false);
    });

    it('closes on a press beside it, on its button again, and for anything else in the bar', async () => {
      await app();
      await page.goto(`${origin}/timing.html`);
      await ready();
      // What the page hears, and an embedded player, which keeps presses to itself.
      await page.evaluate(() => {
        (window as any).pressed = 0;
        document.addEventListener('mousedown', () => (window as any).pressed++);
        document.addEventListener('click', () => (window as any).pressed++);
        const frame = document.createElement('iframe');
        frame.srcdoc = '<body style="background:#222">';
        frame.style.cssText = 'position:fixed;left:0;top:400px;width:600px;height:300px';
        document.body.append(frame);
      });
      const pressed = () => page.evaluate(() => (window as any).pressed);
      const click = (name: string) => page.locator('#tvb-ui .bar').getByRole('button', { name, exact: true }).click();

      // By the remote's keys the focus stays in the menu.
      await remote(RED);
      await press('Daha fazla');
      await press('Daha fazla');
      expect(await panel().isVisible()).toBe(false);
      expect(await focusedLabel()).toContain('Daha fazla');

      await click('Daha fazla');
      expect(await panel().isVisible()).toBe(true);
      await click('Daha fazla');
      expect(await panel().isVisible()).toBe(false);
      for (const [x, y] of [[900, 500], [300, 550]]) {
        await click('Daha fazla');
        expect(await panel().isVisible()).toBe(true);
        const before = await pressed();
        await page.mouse.click(x!, y!);
        expect(await panel().isVisible()).toBe(false);
        expect(await pressed()).toBe(before);
        expect(await more().isVisible()).toBe(true);
      }
      // The next press is the page's again.
      const before = await pressed();
      await page.mouse.click(900, 500);
      expect(await pressed()).toBe(before + 2);

      await click('Daha fazla');
      await page.locator('#tvb-ui .address input').click();
      expect(await panel().isVisible()).toBe(false);
      expect(await page.evaluate(() => document.getElementById('tvb-ui')!.shadowRoot!.activeElement!.tagName)).toBe('INPUT');
      await click('Daha fazla');
      await click('Video');
      expect(await panel().innerText()).not.toContain('Geçmiş');
      expect(await panel().isVisible()).toBe(true);
      await click('Video');
      expect(await panel().isVisible()).toBe(false);
    });

    it('leaves with the pointer after a press beside it, where the pointer opened the menu', async () => {
      await app();
      await page.goto(`${origin}/timing.html`);
      await ready();
      await page.mouse.move(700, 300);
      await page.mouse.move(700, 2);
      await more().click();
      expect(await panel().isVisible()).toBe(true);
      await page.mouse.click(700, 500);
      expect(await panel().isVisible()).toBe(false);
      await page.mouse.move(700, 520);
      expect(await more().isVisible()).toBe(false);
    });

    it('puts the page among the sites of the start screen, and records nothing about the visit', async () => {
      await app();
      await page.evaluate(() => localStorage.setItem('tvb:settings', JSON.stringify({ recordHistory: false })));
      await page.reload();
      await menu(0);
      await press('Ana ekrana ekle');
      await expect.poll(() => toast().innerText()).toContain('Ana ekrana eklendi');
      // The request is sealed like a visit: the launch parameters name no page.
      expect(launchParams).not.toContain('timing');
      await page.goto(HOME);
      await expect.poll(() => reported()).toBe(0);
      expect(await page.locator('.tiles .open[aria-label$="/timing.html"]').count()).toBe(1);
      expect(await stored()).toEqual([]);
      // Asking again does not make a second tile.
      await page.goto(`${origin}/timing.html`);
      await ready();
      await remote(RED);
      await press('Daha fazla');
      await press('Ana ekrana ekle');
      await expect.poll(() => toast().innerText()).toContain('Ana ekrana eklendi');
      await page.goto(HOME);
      await expect.poll(() => reported()).toBe(0);
      expect(await page.locator('.tiles .open[aria-label$="/timing.html"]').count()).toBe(1);
    });

    it('goes to the History screen of the start screen, with the page in it', async () => {
      await app();
      // An app starts on its start page with nothing before it; a test tab has a blank entry there.
      await (await page.context().newCDPSession(page)).send('Page.resetNavigationHistory');
      await menu();
      await press('Geçmiş');
      await page.waitForURL(HOME);
      await expect.poll(() => page.locator('#history').isVisible()).toBe(true);
      expect(await page.locator('#history-list .entry .title').allTextContents()).toEqual(['Zamanlama']);
      // The way back from there is the start screen itself.
      await remote(BACK);
      await expect.poll(() => page.locator('#home').isVisible()).toBe(true);
    });

    it('does not take the viewer to History when the start screen is reached any other way', async () => {
      await app();
      await visitSite(`${origin}/timing.html`, 1);
      await page.goto(HOME);
      await expect.poll(() => reported()).toBe(0);
      expect(await page.locator('#history').isVisible()).toBe(false);
      expect(await page.locator('#home').isVisible()).toBe(true);
    });
  });

  describe('the look of the menu on sites', () => {
    const menuLook = () =>
      page.locator('#tvb-ui').evaluate((host: HTMLElement) => ({
        theme: host.dataset.theme,
        from: host.style.getPropertyValue('--a'),
        to: host.style.getPropertyValue('--b'),
      }));
    const choose = async (group: string, name: string) => {
      await page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();
    };

    it('follows the theme and colour chosen on the start screen', async () => {
      await app();
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await choose('Tema', 'Açık');
      await choose('Renk', 'Okyanus');
      await page.goto(`${origin}/timing.html`);
      await ready();
      expect(await menuLook()).toEqual({ theme: 'light', from: '#2563eb', to: '#0fb9a0' });

      // The next site gets the next choice.
      await page.goto(HOME);
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await choose('Tema', 'Koyu');
      await choose('Renk', 'Gün batımı');
      await page.goto(`${origin}/timing.html`);
      await ready();
      expect(await menuLook()).toEqual({ theme: 'dark', from: '#e8457c', to: '#ff9838' });
    });

    it('is the one chosen before the app was last closed, from the first site on', async () => {
      await app();
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await choose('Tema', 'Açık');
      // A new run of the app: the launch parameters start over, the start screen's storage stays.
      launchParams = JSON.stringify({ displayAffinity: 0 });
      await page.goto(HOME);
      await expect.poll(() => launchParams).toContain('"light"');
      await page.goto(`${origin}/timing.html`);
      await ready();
      expect((await menuLook()).theme).toBe('light');
    });

    it('keeps the dark default where nothing was chosen, and shrugs off values nobody offered', async () => {
      await app();
      launchParams = JSON.stringify({ tvb: { key: null, log: [], look: { theme: 'neon', accent: 'x' } } });
      await page.goto(`${origin}/timing.html`);
      await ready();
      expect(await menuLook()).toEqual({ theme: 'dark', from: '#7c5cff', to: '#22b8f0' });
    });

    it('does not lose the look when a site reports its visit', async () => {
      await app();
      await page.getByRole('button', { name: 'Ayarlar' }).click();
      await choose('Tema', 'Açık');
      await visitSite(`${origin}/timing.html`, 1);
      expect(JSON.parse(launchParams).tvb.look).toEqual({ theme: 'light', accent: 'violet', language: 'auto', recordHistory: true });
    });
  });

  it('keeps the recent pages of the first version', async () => {
    await app();
    await page.evaluate(() => localStorage.setItem('tvb:recent', JSON.stringify(['https://a.test/', 'https://b.test/'])));
    await page.reload();
    expect(await page.locator('#recent .chip .name').allTextContents()).toEqual(['a.test', 'b.test']);
    expect(await page.evaluate(() => localStorage.getItem('tvb:recent'))).toBeNull();
  });

  describe('clearing', () => {
    const summary = () => page.locator('#clear-options .group .about').textContent();
    const wipe = () => page.locator('#clear-options .clear-actions button');
    const range = (name: string) => page.getByRole('group', { name: 'Zaman aralığı' }).getByRole('button', { name, exact: true });
    const toClearing = async () => {
      await app();
      await seed(sample());
      await openHistory();
      await page.locator('#open-clear').click();
    };

    it('removes a time range, after asking twice', async () => {
      await toClearing();
      expect(await summary()).toBe('1 sayfa silinecek.');
      await wipe().click();
      expect(await wipe().textContent()).toContain('bir kez daha');
      expect(await stored()).toHaveLength(3);
      await wipe().click();
      expect(await summary()).toBe('1 sayfa silindi.');
      expect((await stored()).map((visit) => visit.url)).toEqual(['https://b.test/', 'https://c.test/']);

      // The last hour has nothing left in it (what else is in "today" depends on the time of day).
      await range('Son 1 saat').click();
      expect(await summary()).toBe('Bu aralıkta silinecek bir şey yok.');
      expect(await wipe().isDisabled()).toBe(true);
      await range('Tümü').click();
      expect(await summary()).toBe('2 sayfa silinecek.');
      await wipe().click();
      await wipe().click();
      expect(await stored()).toEqual([]);
      await remote(BACK);
      expect(await page.locator('#history-list .empty').textContent()).toContain('Henüz geçmiş yok');
    });

    it('does not remove anything when another range is chosen after the first press', async () => {
      await toClearing();
      await wipe().click();
      await range('Son 7 gün').click();
      expect(await wipe().textContent()).toContain('Geçmişi temizle');
      await wipe().click();
      expect(await stored()).toHaveLength(3);
    });

    it('takes the recent pages of the start screen with it', async () => {
      await toClearing();
      await range('Tümü').click();
      await wipe().click();
      await wipe().click();
      await remote(BACK);
      await remote(BACK);
      expect(await page.locator('#recent').isVisible()).toBe(false);
    });
  });

  it('goes back one screen at a time, and gives the focus back', async () => {
    await app();
    await seed(sample());
    await openHistory();
    await page.locator('#open-clear').click();
    expect(await page.locator('#clear-history').isVisible()).toBe(true);
    expect(await page.locator('#clear-history .back').textContent()).toBe('Geçmiş');
    await remote(BACK);
    expect(await page.locator('#history').isVisible()).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('open-clear');
    await remote(BACK);
    expect(await page.locator('#home').isVisible()).toBe(true);
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('open-history');
  });

  it('is reached from the settings too, and goes back there', async () => {
    await app();
    await seed(sample());
    await page.getByRole('button', { name: 'Ayarlar' }).click();
    await page.locator('#options').getByRole('button', { name: 'Temizle', exact: true }).click();
    expect(await page.locator('#clear-history .back').textContent()).toBe('Ayarlar');
    await page.locator('#clear-history .back').click();
    expect(await page.locator('#settings').isVisible()).toBe(true);
  });
});

describe('a site the TV does not accept', () => {
  const LAUNCH = 'luna://com.webos.applicationManager/launch';
  const calls = () => page.evaluate(() => (window as any).luna as { uri: string; payload: any }[]);

  /** The TV's service bridge under its newer name, answering the way the TV does. */
  async function openWithBridge(path: string, reply = '{"returnValue":true}'): Promise<void> {
    await newPage();
    await page.addInitScript((answer) => {
      (window as any).luna = [];
      (window as any).WebOSServiceBridge = function (this: any) {
        this.onservicecallback = null;
        this.call = (uri: string, payload: string) => {
          (window as any).luna.push({ uri, payload: JSON.parse(payload) });
          setTimeout(() => this.onservicecallback?.(answer), 0);
        };
      };
    }, reply);
    await page.route(/^https:/, (route) => route.abort());
    await injectLikeWebOS(page, SCRIPT);
    await page.goto(`${origin}/${path}`);
    await ready();
  }

  it('is handed to the TV browser from the menu, by an address only we can ask with', async () => {
    await openWithBridge('timing.html');
    expect(await page.evaluate(() => 'WebOSServiceBridge' in window)).toBe(false);
    await remote(RED);
    await press('Daha fazla');
    await press('TV tarayıcısı');
    await expect.poll(calls).toEqual([
      { uri: LAUNCH, payload: { id: 'com.webos.app.browser', params: { target: `${origin}/timing.html` } } },
    ]);
  });

  it('is handed over without the check\'s own parameters', async () => {
    await openWithBridge('timing.html?film=1&__cf_chl_rt_tk=abc-123');
    await remote(RED);
    await press('Daha fazla');
    await press('TV tarayıcısı');
    await expect.poll(async () => (await calls())[0]?.payload.params.target).toBe(`${origin}/timing.html?film=1`);
  });

  it('says so when the TV does not take it', async () => {
    await openWithBridge('timing.html', '{"returnValue":false}');
    await remote(RED);
    await press('Daha fazla');
    await press('TV tarayıcısı');
    await expect.poll(() => toast().innerText()).toContain('TV tarayıcısı açılamadı');
  });

  it('keeps the viewer in Seyir when the check comes back', async () => {
    await openWithBridge('challenge.html');
    await page.waitForTimeout(400);
    expect(await toast().isVisible()).toBe(false);
    await page.reload();
    await ready();
    await expect.poll(() => toast().innerText()).toContain('doğrulamayı');
    expect(await toast().getByRole('button').allTextContents()).toEqual(["Seyir'de tekrar dene"]);
    expect(await calls()).toEqual([]);
  });

  it('lets the browser activate a focused verification control once on OK', async () => {
    await openWithBridge('challenge.html');
    await page.evaluate(() => {
      const control = document.createElement('button');
      control.id = 'confirm';
      control.addEventListener('click', (event) => { control.textContent += String(event.isTrusted); });
      document.body.append(control);
      control.focus();
    });
    await page.keyboard.press('Enter');
    expect(await page.locator('#confirm').textContent()).toBe('true');
    expect(await calls()).toEqual([]);
  });

  it('leaves verification requests alone, keeps redirect protection and resumes blocking on success', async () => {
    await openWithBridge('challenge.html?__cf_chl_tk=first');
    expect(await page.evaluate(() => [
      window.fetch === (window as any).originalFetch,
      XMLHttpRequest.prototype.open === (window as any).originalXhrOpen,
    ])).toEqual([true, true]);
    await page.evaluate((url) => location.replace(url), `${other}/timing.html`);
    await expect.poll(() => toast().textContent()).toContain('Yönlendirme engellendi');
    await page.evaluate(() => location.replace('/ads.html'));
    await page.waitForURL(`${origin}/ads.html`);
    await ready();
    expect(await page.locator('#frame').count()).toBe(0);
    expect(await calls()).toEqual([]);
  });

  it('forgets a check after a successful navigation on the site', async () => {
    await openWithBridge('challenge.html');
    await page.goto(`${origin}/timing.html`);
    await ready();
    await page.goto(`${origin}/challenge.html`);
    await ready();
    expect(await toast().isVisible()).toBe(false);
  });

  it.each([
    ['reload', 'location.reload()'],
    ['replace', 'location.replace(location.href)'],
    ['token change', 'location.replace("?__cf_chl_rt_tk=next")'],
  ])('allows the site to finish a second check by itself after a film click (%s)', async (_, attempt) => {
    await openWithBridge('timing.html');
    const film = `${origin}/film/example`;
    let loads = 0;
    await page.route((url) => url.origin + url.pathname === film, (route) => {
      loads++;
      if (loads === 3) return route.fulfill({ contentType: 'text/html', body: '<h1>Film</h1>' });
      return route.fulfill({
        status: 403, contentType: 'text/html', headers: { 'cf-mitigated': 'challenge' },
        body: '<script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script>' +
          '<h2>Check</h2>' + (loads === 2 ? `<script>setTimeout(() => { ${attempt}; }, 300)</script>` : ''),
      });
    });
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.href = '/film/example';
      link.textContent = 'Film';
      document.body.append(link);
    });
    await page.getByRole('link', { name: 'Film' }).click();
    await ready();
    expect(await toast().isVisible()).toBe(false);
    // The second response can complete without a click. Never cancel its return to the film.
    await page.reload();
    await page.waitForSelector('h1');
    await ready();
    expect(loads).toBe(3);
    expect(await toast().isVisible()).toBe(false);
    expect(await calls()).toEqual([]);
  });

  it('allows a completed interactive check in another origin’s frame to reload the film page', async () => {
    await openWithBridge('challenge.html');
    await page.route(`${other}/verify`, (route) => route.fulfill({
      contentType: 'text/html',
      body: '<button onclick="parent.postMessage(1, &quot;*&quot;)">Confirm</button>',
    }));
    await page.route(`${origin}/challenge.html`, (route) => route.fulfill({
      status: 403, contentType: 'text/html',
      body: `<script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script>
        <script>window.onmessage = e => { if (e.origin === '${other}') location.reload() }</script>
        <iframe src="${other}/verify"></iframe>`,
    }), { times: 1 });
    await page.reload();
    await ready();
    expect(await toast().isVisible()).toBe(true);
    await page.route(`${origin}/challenge.html`, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Film</h1>' }));
    await page.frameLocator('iframe').getByRole('button').click();
    await page.waitForSelector('h1');
    await ready();
    expect(await toast().isVisible()).toBe(false);
    expect(await calls()).toEqual([]);
  });

  it('keeps the live token on the check but leaves it out of the address field and a manual reload', async () => {
    const path = 'challenge.html?__cf_chl_tk=temporary&q=a%20b#part';
    const clean = `${origin}/challenge.html?q=a%20b#part`;
    await openWithBridge(path);
    await remote(RED);
    expect(await page.locator('#tvb-ui input').inputValue()).toBe(clean);
    expect(page.url()).toBe(`${origin}/${path}`);
    await press('Yenile');
    await page.waitForURL(clean);
    await ready();
    expect(await toast().isVisible()).toBe(true);
  });

  it('recognises a 403 check whose script was removed before injection, but ignores a successful page', async () => {
    await openWithBridge('challenge.html');
    let status = 403;
    await page.route(`${origin}/challenge.html`, (route) => route.fulfill({
      status,
      contentType: 'text/html',
      body: '<script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script>' +
        '<script>document.scripts[0].remove()</script>',
    }));
    await page.reload();
    await ready();
    expect(await toast().isVisible()).toBe(true);
    status = 200;
    await page.reload();
    await ready();
    expect(await toast().isVisible()).toBe(false);
  });

  it('retries in Seyir on a real remote press, replacing the temporary URL in the Back stack', async () => {
    await openWithBridge('timing.html');
    const destination = `${origin}/challenge.html?film=a%20b&flag&x=~`;
    await page.goto(`${destination}&__cf_chl_tk=first#part`);
    await ready();
    const again = `${destination}&__cf_chl_rt_tk=second#part`;
    await page.evaluate((url) => location.replace(url), again);
    await page.waitForURL(again);
    await ready();
    // Only the clean address returns the simulated destination.
    await page.route(destination, (route) => route.fulfill({ contentType: 'text/html', body: '<h1>Film</h1>' }));
    const retry = toast().getByRole('button', { name: "Seyir'de tekrar dene" });
    await retry.evaluate((button: HTMLButtonElement) => button.click());
    expect(page.url()).toBe(again);
    expect(await calls()).toEqual([]);
    await page.keyboard.press('ArrowDown');
    expect(await focusedLabel()).toBe("Seyir'de tekrar dene");
    await page.keyboard.press('Enter');
    await page.waitForURL(`${destination}#part`);
    await ready();
    expect(await page.locator('h1').textContent()).toBe('Film');
    expect(await toast().isVisible()).toBe(false);
    await remote(BACK);
    await page.waitForURL(`${origin}/timing.html`);
  });

  it('retries a check with no visible token even when the address has a fragment', async () => {
    await openWithBridge('challenge.html#part');
    await page.reload();
    await ready();
    const nextDocument = page.waitForRequest((request) => request.isNavigationRequest(), { timeout: 2000 });
    await press("Seyir'de tekrar dene");
    expect((await nextDocument).url()).toBe(`${origin}/challenge.html`);
    await ready();
    expect(await toast().isVisible()).toBe(true);
    expect(await calls()).toEqual([]);
  });

  it('keeps the player marker until verification finishes and never sends it to the TV browser', async () => {
    const destination = `${origin}/challenge.html?film=a%20b&flag&x=~`;
    await openWithBridge('challenge.html?film=a%20b&flag&__cf_chl_tk=first&x=~#tvb-play');
    expect(await toast().isVisible()).toBe(false);
    expect(new URL(page.url()).hash).toBe('#tvb-play');
    await page.goto(`${destination}&__cf_chl_rt_tk=second#tvb-play`);
    await ready();
    expect(await toast().innerText()).toContain('doğrulamayı');
    expect(await calls()).toEqual([]);
    await remote(RED);
    await press('Daha fazla');
    await press('TV tarayıcısı');
    await expect.poll(async () => (await calls())[0]?.payload.params.target).toBe(destination);
  });

  it('does not offer it on an ordinary page, however often it loads', async () => {
    await openWithBridge('timing.html');
    await page.reload();
    await ready();
    await page.reload();
    await ready();
    await page.waitForTimeout(400);
    expect(await toast().isVisible()).toBe(false);
  });
});

describe('the wheel of the remote', () => {
  const at = (x: number, y: number) => page.mouse.move(x, y);
  const scrolled = () => page.evaluate(() => Math.round(scrollY));
  const boxTop = () => page.evaluate(() => Math.round(document.getElementById('box')?.scrollTop ?? 0));
  /** The page needs a moment to roll to where it was sent. */
  const settled = async () => {
    let last = -1;
    await expect.poll(async () => (last === (last = (await scrolled()) + (await boxTop()))), { timeout: 4_000 }).toBe(true);
  };

  it('scrolls a site by itself, and stops where it was sent', async () => {
    await open('scroll.html');
    await at(900, 500);
    await page.mouse.wheel(0, 200);
    await settled();
    expect(await scrolled()).toBe(300);
    // Several notches in a row add up, and the way back too.
    for (let notch = 0; notch < 5; notch++) await page.mouse.wheel(0, 120);
    await settled();
    expect(await scrolled()).toBe(1200);
    await page.mouse.wheel(0, -400);
    await settled();
    expect(await scrolled()).toBe(600);
  });

  it('does not run past the top or the bottom of the page', async () => {
    await open('scroll.html');
    await at(900, 500);
    await page.mouse.wheel(0, -500);
    await settled();
    expect(await scrolled()).toBe(0);
    await page.evaluate(() => scrollTo(0, 1e6));
    const end = await scrolled();
    await page.mouse.wheel(0, 500);
    await settled();
    expect(await scrolled()).toBe(end);
  });

  it('scrolls the box under the pointer first, then the page', async () => {
    await open('scroll.html');
    await at(200, 200);
    await page.mouse.wheel(0, 200);
    await settled();
    expect([await boxTop(), await scrolled()]).toEqual([300, 0]);
    await page.evaluate(() => (document.getElementById('box')!.scrollTop = 1e6));
    const bottom = await boxTop();
    await page.mouse.wheel(0, 200);
    await settled();
    expect([await boxTop(), await scrolled()]).toEqual([bottom, 300]);
  });

  it('leaves the wheel to a page that uses it itself', async () => {
    await open('scroll.html');
    await at(600, 200);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(400);
    expect(await scrolled()).toBe(0);
  });

  it('does not scroll a page that took scrolling away', async () => {
    await open('scroll.html');
    await page.evaluate(() => (document.body.style.overflow = 'hidden'));
    await at(900, 500);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(400);
    expect(await scrolled()).toBe(0);
  });

  it('scrolls the start screen', async () => {
    await newPage();
    await fakeSystem();
    await page.goto(HOME);
    await page.evaluate(() => (document.body.style.minHeight = '4000px'));
    await at(600, 400);
    await page.mouse.wheel(0, 200);
    await settled();
    expect(await scrolled()).toBe(300);
  });
});
