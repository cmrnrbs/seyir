import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { extensionId } from './build.mjs';

const ext = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const video = await readFile(new URL('../tests/fixtures/video.html', import.meta.url));
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(video);
});
server.listen(0,'127.0.0.1');
await once(server, 'listening');
const address = 'http://127.0.0.1:' + server.address().port + '/';
let context;
try {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin',
    viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
  });
  await context.route('https://**/*', route => route.abort());
  let page = context.pages()[0] ?? await context.newPage();
  context.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message); });
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 190)); });
  await page.goto(home + '#player-test');
  // The full-screen sample deliberately conceals the home screen until the player exits.
  await page.waitForSelector('#greeting:not(:empty)', { state: 'attached' });
  const sample = page.locator('video');
  await page.waitForFunction(() => {
    const video = document.querySelector('video');
    return video && video.currentTime > 0.6 && video.getVideoPlaybackQuality().totalVideoFrames > 2;
  });
  assert.equal(page.url(), home);
  assert.equal(await sample.evaluate(v => v.currentSrc), new URL('sample.webm', home).href);
  await page.keyboard.press('Enter');
  assert.equal(await sample.evaluate(v => v.paused), true);
  await page.keyboard.press('Escape');
  await page.waitForSelector('video', { state: 'detached' });
  await page.locator('#address:focus').waitFor();
  console.log('OK: bundled WebM frames, OK and exit');
  // Nothing chosen yet: the language is the TV's, here and in the menu on the site below.
  assert.equal(await page.evaluate(() => [document.documentElement.lang, localStorage.getItem('tvb:settings')].join()), 'tr,');
  // The missing isolation is said in the settings.
  await page.locator('#open-settings').click();
  await page.getByText('sekmeler birbirinden tam yalıtılmış değildir').waitFor();
  // The privacy policy is the one of this app: no service bridge, no sandbox, and the engine's own list.
  await page.locator('#open-privacy').click();
  const policy = await page.locator('#privacy-body').innerText();
  for (const line of ['(sandbox) olmadan', 'kendi tuttuğu gezilen sayfa listesi', 'Engellemeyi kapattığınız sitelerin adresleri', '26 Aralık 2026']) assert.ok(policy.includes(line), line);
  assert.ok(!/köprü|cihazın benzersiz kimliği/.test(policy));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('#address').fill(address);
  await page.locator('#add-favourite').click();
  await page.reload();
  const tile = page.locator('#favourites .open').first();
  await tile.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(address);
  await page.waitForSelector('html[data-tv-browser="injected"]');
  assert.equal(await page.evaluate(() => typeof window.seyirMailbox), 'undefined');
  await page.mouse.move(100, 1);
  const bar = page.locator('#tvb-ui .bar');
  await bar.waitFor({ state: 'visible' });
  console.log('Menu:', (await bar.innerText()).slice(0, 180));
  // The start screen comes over the page, in a tab of its own.
  const over = context.waitForEvent('page');
  await bar.getByRole('button', { name: /Ana sayfa|Ana ekran|Home/i }).first().click();
  page = await over;
  await page.waitForURL(home);
  await page.locator('#recent .chip').first().waitFor();
  assert.equal(await page.locator('#favourites .open').count(), 1);
  await page.locator('#recent .chip').first().click();
  await page.waitForURL(address);
  await page.locator('#tvb-ui .fab').click();
  await page.waitForFunction(() => !document.querySelector('video').paused);
  assert.deepEqual(await page.locator('video').boundingBox(), { x: 0, y: 0, width: 1280, height: 720 });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  const playback = await page.locator('video').evaluate(v => ({ time: v.currentTime, paused: v.paused }));
  assert.ok(playback.time >= 10 && playback.paused);
  assert.deepEqual(errors, []);
  console.log('OK: local start page, saved favourite, remote Enter, isolated content, toolbar, Home, history, full-screen player, seek and pause');
} finally {
  await context?.close();
  server.close();
}
