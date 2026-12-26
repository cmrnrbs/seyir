// A press on a site's own player, which opens an ad window as well, as some video sites do. Playwright tells every page that
// it is on screen, so this speaks to Chromium directly: here a page behind another tab knows that it is.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import './build.mjs';

const ext = process.argv[2] ?? fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const clip = await readFile(new URL('../dist/seyir-chromium/media/sample.webm', import.meta.url));
let port;
const server = createServer((req, res) => {
  if (req.url === '/klip.webm') {
    const [, from = 0, to = clip.length - 1] = /bytes=(\d+)-(\d+)?/.exec(req.headers.range ?? '') ?? [];
    const body = clip.subarray(Number(from), Number(to) + 1);
    res.writeHead(206, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': body.length, 'Content-Range': `bytes ${from}-${to}/${clip.length}` });
    return res.end(body);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  if (req.url === '/film') return res.end(`<!doctype html><title>Film</title><body style="margin:0"><iframe src="http://localhost:${port}/oynatici" allow="autoplay" width="640" height="360" style="border:0"></iframe>`);
  if (req.url === '/reklam') return res.end('<!doctype html><title>Reklam</title>');
  res.end(`<!doctype html><title>Oynatıcı</title><body style="margin:0"><video src="/klip.webm" loop style="width:640px;height:360px"></video><script>
    const video = document.querySelector('video');
    window.seen = [];
    document.addEventListener('visibilitychange', () => seen.push(document.visibilityState));
    video.onclick = () => { if (!video.paused) return; video.play(); if (!window.ad) window.ad = window.open('http://reklam.test:${port}/reklam'); };
  </script>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
({ port } = server.address());

const profile = await mkdtemp(join(tmpdir(), 'seyir-film-'));
const browser = spawn(chromium.executablePath(), [
  '--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=1280,720', '--no-first-run',
  '--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en', '--autoplay-policy=no-user-gesture-required',
  // The ad is on a site of its own.
  '--host-resolver-rules=MAP reklam.test 127.0.0.1', 'about:blank',
], { stdio: 'ignore' });
const closed = once(browser, 'exit');
try {
  let debugging;
  for (let i = 0; i < 100 && !debugging; i++) {
    await sleep(100);
    debugging = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
  }
  const targets = async () => (await fetch(`http://127.0.0.1:${debugging}/json`)).json();
  const target = async part => {
    for (let i = 0; i < 60; i++) {
      const found = (await targets()).find(({ url }) => url.includes(part));
      if (found) return found;
      await sleep(100);
    }
    throw Error('Nothing at ' + part);
  };
  /** One command to a page, frame or worker. */
  const tell = async ({ webSocketDebuggerUrl }, method, params) => {
    const socket = new WebSocket(webSocketDebuggerUrl);
    await once(socket, 'open');
    const answer = new Promise(resolve => socket.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data);
      if (message.id === 1) resolve(message);
    }));
    socket.send(JSON.stringify({ id: 1, method, params }));
    const { result, error } = await answer;
    socket.close();
    if (error || result.exceptionDetails) throw Error(JSON.stringify(error ?? result.exceptionDetails));
    return result;
  };
  const run = async (where, expression) => (await tell(where, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: false })).result.value;

  const until = async (where, condition) => {
    for (let i = 0; i < 60; i++) {
      if (await run(where, condition)) return;
      await sleep(100);
    }
    throw Error('Never: ' + condition);
  };
  // The extension is there first: a page that Chromium opens as it starts can come before it.
  const worker = await target('/worker');
  await tell(await target('about:blank'), 'Page.navigate', { url: `http://127.0.0.1:${port}/film` });
  const page = await target('/film');
  const player = await target('/oynatici');
  await until(page, 'document.documentElement.dataset.tvBrowser === "injected"');
  await until(player, 'video.readyState > 2');
  const state = async () => JSON.parse(await run(player, 'JSON.stringify({ seen, paused: video.paused, time: video.currentTime, pressed: Boolean(window.ad) })'));
  const tabs = async () => JSON.parse(await run(worker, 'chrome.tabs.query({}).then(tabs => JSON.stringify(tabs.map(tab => [new URL(tab.url || tab.pendingUrl).pathname, tab.active, tab.mutedInfo.muted])))'));
  const pointer = (type, x, y) => tell(page, 'Input.dispatchMouseEvent', { type, x, y, ...(type === 'mouseMoved' ? {} : { button: 'left', clickCount: 1 }) });
  const press = async (x, y) => {
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await pointer(type, x, y);
    await sleep(200);
  };
  // A frame takes no presses before it has been drawn.
  for (let i = 0; i < 20 && !(await state()).pressed; i++) await press(320, 180);
  await sleep(2000);
  const pressed = await state();
  console.log(JSON.stringify(pressed), JSON.stringify(await tabs()));
  assert.ok(pressed.seen.includes('hidden'), 'The ad was in front for a moment, as on the TV');
  assert.equal(pressed.paused, false);
  assert.ok(pressed.time > 1);
  assert.deepEqual(await tabs(), [['/film', true, false]]);
  console.log('OK: the film plays on, with sound, when the press on the player opens an ad as well');

  await pointer('mouseMoved', 900, 300);
  await pointer('mouseMoved', 900, 1);
  await sleep(300);
  const button = await run(page, `(() => { const box = document.getElementById('tvb-ui').shadowRoot.querySelector('[data-action="tabs"]').getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; })()`);
  await press(...button);
  await until(player, 'video.paused');
  await sleep(300);
  assert.deepEqual(await tabs(), [['/film', false, true], ['/index.html', true, false]]);
  console.log('OK: it stops when the viewer goes to another tab');

  // The player on a page of its own, where ours can take the video: the offer is not lost to the message about the ad.
  await run(worker, 'chrome.tabs.query({ active: false }).then(([tab]) => chrome.tabs.update(tab.id, { active: true })).then(() => 1)');
  await tell(page, 'Page.navigate', { url: `http://localhost:${port}/oynatici` });
  await until(page, 'location.pathname === "/oynatici" && document.documentElement.dataset.tvBrowser === "injected" && video.readyState > 2');
  for (let i = 0; i < 20 && !await run(page, 'Boolean(window.ad)'); i++) await press(320, 180);
  await sleep(1500);
  assert.equal(await run(page, 'video.paused'), false);
  assert.match(await run(page, "document.getElementById('tvb-ui').shadowRoot.querySelector('.toast:not([hidden])')?.textContent ?? ''"), /Video bulundu/);
  await tell(page, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: 13, key: 'Enter' });
  await tell(page, 'Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: 13, key: 'Enter' });
  await until(page, "'playing' in document.getElementById('tvb-ui').dataset");
  assert.equal(await run(page, 'video.paused'), false);
  console.log('OK: Seyir still offers its player, and OK opens it');
} finally {
  browser.kill();
  await closed;
  server.close();
  server.closeAllConnections();
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
