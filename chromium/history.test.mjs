// "Keep history" on the start screen: while it is off, no page leaves anything about itself in the extension's storage.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { extensionId } from './build.mjs';

const ext = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Sayfa ${req.url}</title><p>Sayfa`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const site = `http://127.0.0.1:${server.address().port}`;
const context = await chromium.launchPersistentContext('', {
  channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin', viewport: { width: 1280, height: 720 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
});
try {
  context.setDefaultTimeout(6000);
  const start = context.pages()[0] ?? await context.newPage();
  await start.goto(home);
  await start.waitForSelector('#greeting:not(:empty)');
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const notes = () => worker.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter(key => key.startsWith('visit/')).length);
  const visit = async (page, path) => {
    await page.goto(site + path);
    await page.waitForSelector('html[data-tv-browser="injected"]');
    await page.waitForTimeout(500);
  };
  const keep = async choice => {
    await start.bringToFront();
    await start.goto(home);
    await start.locator('#open-settings').click();
    await start.getByRole('group', { name: 'Geçmişi kaydet' }).getByRole('button', { name: choice }).click();
  };
  const page = await context.newPage();
  await visit(page, '/one');
  assert.equal(await notes(), 1);
  await keep('Kapalı');
  assert.equal(await notes(), 0);
  // The page that was open all along goes to an address of its own.
  await page.evaluate(() => history.pushState(null, '', '/one/more'));
  await page.waitForTimeout(1600);
  await visit(page, '/two');
  // Past the second report as well, which waits for the title to settle.
  await page.waitForTimeout(4200);
  assert.equal(await notes(), 0);
  console.log('OK: with the history off a page leaves no note, not even one that was open before');
  await keep('Açık');
  await visit(page, '/three');
  assert.equal(await notes(), 1);
  await start.goto(home);
  await start.getByRole('button', { name: 'Geçmiş', exact: true }).click();
  await start.locator('#history-list .entry').first().waitFor();
  const titles = await start.locator('#history-list .entry .title').allTextContents();
  assert.deepEqual(titles, ['Sayfa /three', 'Sayfa /one']);
  console.log('OK: with it on again the pages are in the history, and none from in between');
} finally {
  await context.close();
  server.close();
}
