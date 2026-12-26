// Text boxes with the pointer and OK. The TV's keyboard is not here: this checks that a box asks for it, by taking the
// focus again (keyboard.js), and that nothing typed is lost.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { extensionId } from './build.mjs';

const ext = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const box = `<form onsubmit="window.sent = (window.sent || 0) + 1; return false"><input id="box"></form>
<script>window.seen = []; for (const name of ['blur', 'focus']) box.addEventListener(name, () => seen.push(name));</script>`;
// A name and its password, one below the other.
const login = `<!doctype html><title>Giriş</title><body style="margin-top:200px"><input id="name" value="ad"><br><input id="password" type="password"><br><button>Gir</button>
<script>window.seen = []; for (const name of ['blur', 'focus']) password.addEventListener(name, () => seen.push(name));</script>`;
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (req.url === '/giris') return res.end(login);
  res.end(req.url === '/frame' ? box : `<!doctype html><title>Kutular</title><body style="margin-top:200px">${box}<iframe src="/frame"></iframe>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let context;
try {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin', viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
  });
  context.setDefaultTimeout(6000);
  const page = context.pages()[0] ?? await context.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('html[data-tv-browser="injected"]');
  const inner = page.frames().find(frame => frame.url().endsWith('/frame'));
  for (const frame of [page.mainFrame(), inner]) {
    const field = frame.locator('#box');
    const seen = () => frame.evaluate(() => window.seen.splice(0).join());
    const focused = () => frame.evaluate(() => document.activeElement.id);
    await field.click();
    assert.equal(await seen(), 'focus,blur,focus');
    // On a box that has the focus already, which on its own does nothing.
    await field.click();
    assert.equal(await seen(), 'blur,focus');
    await field.pressSequentially('abcd');
    await page.keyboard.press('ArrowLeft');
    const caret = () => field.evaluate(node => [node.value, node.selectionStart]);
    assert.deepEqual(await caret(), ['abcd', 3]);
    await field.click({ position: { x: 4, y: 8 } });
    assert.deepEqual(await caret(), ['abcd', 0]);
    assert.equal(await focused(), 'box');
    // With something in the box OK is Enter.
    await page.keyboard.press('Enter');
    assert.equal(await frame.evaluate(() => window.sent), 1);
  }
  const main = page.locator('#box');
  await main.fill('');
  await page.evaluate(() => window.seen.splice(0));
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await page.waitForFunction(() => document.activeElement.id === 'box');
  assert.equal(await page.evaluate(() => window.sent), 1);

  // From one box to the next with the arrows: the browser gets to see that the first one is left.
  const focused = () => page.evaluate(() => document.activeElement.id || document.activeElement.tagName);
  await page.goto(`http://127.0.0.1:${server.address().port}/giris`);
  await page.waitForSelector('html[data-tv-browser="injected"]');
  await page.locator('#name').focus();
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.seen.join() === 'focus,blur,focus');
  assert.equal(await focused(), 'password');
  // Two quick presses go two steps.
  await page.locator('#name').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(), 'BUTTON');
  await page.waitForTimeout(250);
  assert.equal(await focused(), 'BUTTON');

  // The start screen, where the address box has the focus from the start.
  await page.goto(home);
  await page.locator('#address:focus').waitFor();
  await page.evaluate(() => { window.seen = []; for (const name of ['blur', 'focus']) document.getElementById('address').addEventListener(name, () => window.seen.push(name)); });
  await page.locator('#address').click();
  assert.equal(await page.evaluate(() => window.seen.join()), 'blur,focus');
  await page.keyboard.press('Enter');
  await page.locator('#address:not(:focus)').waitFor();
  await page.locator('#address:focus').waitFor();
  assert.equal(page.url(), home);
  console.log('OK: a press on a text box, in frames too, and OK in an empty one ask for the keyboard; the text and the caret stay');
} finally {
  await context?.close();
  server.close();
}
