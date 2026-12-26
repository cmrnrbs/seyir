// Tabs and the remote's Back in a real Chromium, on loopback pages under two names, which makes them two sites.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { extensionId } from './build.mjs';

const ext = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const video = await readFile(new URL('../tests/fixtures/video.html', import.meta.url), 'utf8');
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (req.url === '/frame') return res.end('<!doctype html><title>Çerçeveli</title><iframe src="/film" allow="autoplay" width="700" height="500"></iframe>');
  res.end(video.replace('<title>Video</title>', `<title>Sayfa ${req.headers.host.split(':')[0]}${req.url}</title><button id="pop" style="position:fixed;top:85px;left:0">Aç</button>`));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const { port } = server.address();
const one = `http://127.0.0.1:${port}`;
const two = `http://localhost:${port}`;
let context;
try {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin', viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en', '--autoplay-policy=no-user-gesture-required'],
  });
  context.setDefaultTimeout(6000);
  await context.route('https://**/*', route => route.abort());
  const errors = [];
  context.on('weberror', e => errors.push(e.error().message));
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const tabs = () => worker.evaluate(async () => (await chrome.tabs.query({})).map(({ url, active, discarded, mutedInfo }) => ({ url, active, discarded, muted: mutedInfo.muted })));
  const active = async () => (await tabs()).filter(tab => tab.active).map(tab => tab.url).join();
  const until = async (check, wanted) => {
    let seen;
    for (let i = 0; i < 60; i++) {
      seen = await check();
      if (JSON.stringify(seen) === JSON.stringify(wanted)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.deepEqual(seen, wanted);
  };
  const pageAt = async url => {
    for (let i = 0; i < 60; i++) {
      const page = context.pages().find(candidate => candidate.url() === url);
      if (page) return page;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('No tab at ' + url + ' among ' + context.pages().map(page => page.url()));
  };
  const menu = async (page, name) => {
    await page.mouse.move(640, 300);
    await page.mouse.move(640, 1);
    await page.locator('#tvb-ui .bar').getByRole('button', { name }).first().click();
  };
  const ready = page => page.waitForSelector('html[data-tv-browser="injected"]');
  /** The page's Seyir is up and knows how many tabs there are. */
  const counted = async (page, count) => {
    await ready(page);
    await until(() => page.locator('#tvb-ui [data-action="tabs"] .badge').textContent(), String(count));
  };

  const first = context.pages()[0] ?? await context.newPage();
  await first.goto(home);
  await first.waitForSelector('#greeting:not(:empty)');
  assert.equal(await first.locator('#tabs').isVisible(), false);
  // Back in a screen of the start screen closes that screen, and only that.
  await first.locator('#open-settings').click();
  await first.locator('#settings').waitFor();
  await first.keyboard.press('Escape');
  await first.locator('#home').waitFor();
  assert.equal(await first.locator('#settings').isVisible(), false);
  // Chosen to open when the app starts. A new tab is no start.
  await first.evaluate(url => localStorage.setItem('tvb:settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('tvb:settings')), startPage: url })), two + '/baslangic');

  await first.locator('#address').fill(one + '/film');
  await first.keyboard.press('Enter');
  await first.waitForURL(one + '/film');
  await ready(first);

  // The player closes on Back; the page stays.
  await first.locator('#tvb-ui .fab').click();
  await first.locator('#tvb-ui[data-playing]').waitFor({ state: 'attached' });
  await first.keyboard.press('Escape');
  await first.locator('#tvb-ui:not([data-playing])').waitFor({ state: 'attached' });
  assert.equal(first.url(), one + '/film');
  assert.equal(await first.locator('video').evaluate(v => v.style.position), '');
  // The timeline takes a press.
  await first.locator('#tvb-ui .fab').click();
  const line = await first.locator('#tvb-ui .progress').boundingBox();
  await first.mouse.click(line.x + line.width / 2, line.y);
  assert.ok(Math.abs(await first.locator('video').evaluate(v => v.currentTime) - 60) < 3);
  await first.keyboard.press('Escape');
  console.log('OK: Back closes the player and the start screen\'s screens, and a press on the timeline seeks');

  // The next Back is the start screen, and the site stays open: in a new tab the start screen is over it.
  await until(() => worker.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter(key => key.startsWith('leaving/')).length), 0);
  await first.keyboard.press('Escape');
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', false], [home, true]]);
  let over = await pageAt(home);
  await over.locator('#tabs .chip').waitFor();
  assert.deepEqual(await over.locator('#tabs .chip .name').allTextContents(), ['Sayfa 127.0.0.1/film']);
  // Another site from there, and Back again: both are open. This is what was reported from the TV.
  await over.locator('#address').fill(two + '/ikinci');
  await over.keyboard.press('Enter');
  await over.waitForURL(two + '/ikinci');
  await counted(over, 2);
  // A page further on that site: Back is that site's own page first.
  await over.evaluate(() => { location.href = '/ucuncu'; });
  await over.waitForURL(two + '/ucuncu');
  await counted(over, 2);
  await over.keyboard.press('Escape');
  await over.waitForURL(two + '/ikinci');
  await counted(over, 2);
  // From inside a player's frame, where a press leaves the remote's keys.
  await over.evaluate(() => { const frame = document.createElement('iframe'); frame.src = '/film'; frame.id = 'player'; document.body.append(frame); });
  const inner = await until(() => over.frames().length, 2).then(() => over.frames()[1]);
  await inner.waitForSelector('button');
  await inner.locator('button').first().focus();
  await new Promise(resolve => setTimeout(resolve, 300));
  await over.keyboard.press('Escape');
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', false], [two + '/ikinci', false], [home, true]]);
  over = await pageAt(home);
  await over.locator('#tabs .chip').nth(1).waitFor();
  assert.deepEqual(await over.locator('#tabs .chip .name').allTextContents(), ['Sayfa localhost/ikinci', 'Sayfa 127.0.0.1/film']);
  // Here the next Back is the browser's, which asks before it closes the app: the viewer is not sent round in a circle.
  await over.evaluate(() => addEventListener('keydown', e => { window.left = !e.defaultPrevented; }));
  await over.keyboard.press('Escape');
  assert.equal(await over.evaluate(() => window.left), true);
  // The menu's own Back does the same as the remote's.
  await over.locator('#tabs .chip').first().click();
  await until(active, two + '/ikinci');
  const reported = await pageAt(two + '/ikinci');
  await menu(reported, 'Geri');
  await until(active, home);
  over = await pageAt(home);
  await over.locator('#tabs .round').first().click();
  await until(async () => (await tabs()).map(tab => tab.url), [one + '/film', home]);
  await until(() => over.locator('#tabs .chip').count(), 1);
  await over.locator('#tabs .chip').first().click();
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', true]]);
  console.log('OK: Back from a site is the start screen, and the site stays among the open tabs');

  // The start screen over the page, with the page in its list.
  await first.locator('video').evaluate(v => v.play());
  await menu(first, 'Sekmeler');
  await until(active, home);
  let start = await pageAt(home);
  await start.locator('#tabs .chip').waitFor();
  assert.deepEqual(await start.locator('#tabs .chip .name').allTextContents(), ['Sayfa 127.0.0.1/film']);
  assert.equal(await start.evaluate(() => document.activeElement.closest('.tab') !== null), true);
  assert.equal(await start.evaluate(() => history.length), 1);
  await until(async () => (await tabs()).map(tab => tab.muted), [true, false]);
  assert.equal(first.url(), one + '/film');

  // Back from there: the page again, and the start screen is gone.
  await start.keyboard.press('Escape');
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active, tab.muted]), [[one + '/film', true, false]]);

  // A second site in a tab of its own.
  await menu(first, 'Sekmeler');
  start = await pageAt(home);
  await start.locator('#address').fill(two + '/dizi');
  await start.keyboard.press('Enter');
  await start.waitForURL(two + '/dizi');
  const second = start;
  await counted(second, 2);
  // The other tab's name and address are nowhere a site could read them.
  assert.equal(await second.evaluate(() => document.getElementById('tvb-ui').shadowRoot.innerHTML.includes('127.0.0.1')), false);

  await menu(second, 'Sekmeler');
  start = await pageAt(home);
  await start.locator('#tabs .chip').nth(1).waitFor();
  assert.deepEqual(await start.locator('#tabs .chip .name').allTextContents(), ['Sayfa localhost/dizi', 'Sayfa 127.0.0.1/film']);
  if (process.argv[2]) await start.screenshot({ path: process.argv[2] });
  await start.locator('#tabs .chip').nth(1).click();
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', true], [two + '/dizi', false]]);
  console.log('OK: a new tab, the list on the start screen, switching, and Back to the page');

  // Home and the history come over the page as well, and both tabs stay open.
  const pages = async () => (await tabs()).map(tab => tab.url).filter(url => url !== home);
  await menu(first, 'Ana sayfa');
  await until(active, home);
  start = await pageAt(home);
  await start.locator('#tabs .chip').nth(1).waitFor();
  assert.deepEqual(await pages(), [one + '/film', two + '/dizi']);
  await start.keyboard.press('Escape');
  await until(active, one + '/film');
  await menu(first, 'Daha fazla');
  // Pressed again, the button takes its list away.
  await first.locator('#tvb-ui .bar').getByRole('button', { name: 'Daha fazla', exact: true }).click();
  await first.locator('#tvb-ui .panel').waitFor({ state: 'hidden' });
  await first.locator('#tvb-ui .bar').getByRole('button', { name: 'Daha fazla', exact: true }).click();
  await first.locator('#tvb-ui .panel').getByRole('button', { name: 'Geçmiş' }).click();
  await until(active, home);
  start = await pageAt(home);
  await start.locator('#history .entry').first().waitFor();
  assert.ok((await start.locator('#history .entry').count()) >= 2);
  await start.locator('#history .back').click();
  await start.locator('#tabs .chip').nth(1).waitFor();
  assert.deepEqual((await start.locator('#tabs .chip .name').allTextContents()).sort(), ['Sayfa 127.0.0.1/film', 'Sayfa localhost/dizi']);
  await start.locator('#tabs .chip').first().click();
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', true], [two + '/dizi', false]]);
  console.log('OK: Home and the history leave the open tabs as they are');

  // What the page opens on its own: another site is turned away and offered, its own site gets a tab.
  // Not within the three seconds in which it would be taken for the ad that came with a press on the player (tabs.js).
  await first.waitForTimeout(3100);
  await first.evaluate(url => { document.getElementById('pop').onclick = () => { window.open(url); }; }, two + '/reklam');
  await first.locator('#pop').click();
  // In place of the offer to open the film's player, where that is still up.
  await first.locator('#tvb-ui .toast:not([hidden])', { hasText: 'Açılır pencere engellendi: localhost' }).waitFor();
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', true], [two + '/dizi', false]]);
  await first.locator('#tvb-ui .toast button').click();
  await until(active, two + '/reklam');
  await counted(await pageAt(two + '/reklam'), 3);
  await (await pageAt(two + '/reklam')).keyboard.press('Escape');
  await until(active, one + '/film');
  // An empty window first, its address later, which is how ads get past a look at the address.
  await first.evaluate(url => { document.getElementById('pop').onclick = () => { const w = window.open(''); setTimeout(() => { w.location = url; }, 50); }; }, two + '/reklam');
  await first.locator('#pop').click();
  await until(async () => (await tabs()).map(tab => tab.url), [one + '/film', two + '/dizi']);
  await first.evaluate(() => { document.getElementById('pop').onclick = () => { window.open('/bolum', '', 'width=400,height=300'); }; });
  await first.locator('#pop').click();
  await until(active, one + '/bolum');
  const own = await pageAt(one + '/bolum');
  assert.equal(await worker.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['normal', 'popup'] })).length), 1);
  await counted(own, 3);
  // A tab without pages before it closes on Back.
  await own.keyboard.press('Escape');
  await until(async () => (await tabs()).map(tab => [tab.url, tab.active]), [[one + '/film', true], [two + '/dizi', false]]);
  console.log('OK: popups to other sites are turned away, the site\'s own open as tabs, and Back closes them');

  // Closing from the list, one after the other, with the remote staying in place.
  await menu(first, 'Sekmeler');
  start = await pageAt(home);
  await start.locator('#tabs .round').nth(1).waitFor();
  await start.locator('#tabs .round').nth(0).focus();
  await start.keyboard.press('Enter');
  await until(() => start.locator('#tabs .chip').count(), 1);
  assert.equal(await start.evaluate(() => document.activeElement.closest('.tab') !== null), true);
  await start.locator('#tabs .round').first().click();
  await until(async () => (await tabs()).map(tab => tab.url), [home]);
  await start.locator('#tabs').waitFor({ state: 'hidden' });
  assert.deepEqual(errors, []);
  console.log('OK: tabs close from the list');
} finally {
  await context?.close();
  server.close();
}
