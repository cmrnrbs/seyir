// Requests to ad servers never leave, on loopback pages under made-up names; every name leads to this computer.
// The extension's folder is read-only here, as on the TV.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { chmod, cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extensionId } from './build.mjs';

const built = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const easylist = JSON.parse(await readFile(new URL('../filters/easylist.json', import.meta.url), 'utf8'));
const asked = [];
const server = createServer((req, res) => {
  const host = req.headers.host.split(':')[0];
  const at = name => `//${name}:${server.address().port}`;
  if (host !== 'film.example') asked.push(host + req.url);
  if (req.url.endsWith('.js')) return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(`(window.ran ??= []).push(${JSON.stringify(req.url)})`);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  if (host === 'player.example') return res.end(`<!doctype html><title>Player</title><script src="${at('ads.doubleclick.net')}/player.js"></script>`);
  if (req.url !== '/') return res.end('<!doctype html><title>Other</title>');
  res.end(`<!doctype html><title>Film</title><script src="${at('ads.doubleclick.net')}/parser.js"></script>
<script src="${at('cdn.example')}/site.js"></script><script src="${at(easylist.windowHosts[0])}/shared.js"></script>
<script src="${at('imasdk.googleapis.com')}/ima3.js"></script>
<iframe src="${at('player.example')}/"></iframe><iframe src="${at('ads.doubleclick.net')}/frame.html"></iframe>
<script>fetch('${at('ads.doubleclick.net')}/fetched').catch(() => {})</script>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const site = `http://film.example:${server.address().port}/`;
const work = await mkdtemp(join(tmpdir(), 'seyir-requests-'));
const ext = join(work, 'ext');
await cp(built, ext, { recursive: true });
await chmod(ext, 0o555);
const run = async visit => {
  const context = await chromium.launchPersistentContext(join(work, 'profile'), {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin', viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en', '--host-resolver-rules=MAP * 127.0.0.1'],
  });
  context.setDefaultTimeout(8000);
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(home);
    await page.waitForSelector('#greeting:not(:empty)');
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    const began = Date.now();
    while (!(await worker.evaluate(() => chrome.storage.session.get('off'))).off) {
      assert.ok(Date.now() - began < 8000, 'The rules are not in place');
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    /** What the page's servers were asked for, and what ran, once everything on it has had its turn. */
    const load = async go => {
      asked.length = 0;
      await go();
      await page.waitForSelector('html[data-tv-browser="injected"]');
      await page.waitForTimeout(700);
      return { asked: asked.filter(url => url.startsWith('ads.')).map(url => url.split('/')[1]).sort(), ran: await page.evaluate(() => window.ran) };
    };
    const flip = async () => {
      await page.mouse.move(640, 300);
      await page.mouse.move(640, 1);
      const reloaded = page.waitForEvent('load');
      await page.locator('#tvb-ui .bar').getByRole('button', { name: /^Engelleme/ }).click();
      await reloaded;
    };
    await visit({ context, page, worker, load, flip });
  } finally {
    await context.close();
  }
};
const quiet = { asked: [], ran: ['/site.js', '/shared.js', '/ima3.js'] };
const loud = { asked: ['fetched', 'frame.html', 'parser.js', 'player.js'], ran: ['/parser.js', '/site.js', '/shared.js', '/ima3.js'] };
try {
  await run(async ({ page, load, flip }) => {
    assert.deepEqual(await load(() => page.goto(site)), quiet);
    assert.ok(asked.some(url => url.startsWith('player.example')), 'The player\'s frame did not load');
    // An ad that comes later, and the site's own request to the same place as an ad server's.
    await page.evaluate(port => {
      for (const name of ['late.js', 'late.html']) {
        const node = document.createElement(name.endsWith('js') ? 'script' : 'iframe');
        node.src = `//ads.doubleclick.net:${port}/${name}`;
        document.body.append(node);
      }
    }, server.address().port);
    await page.waitForTimeout(400);
    assert.ok(!asked.some(url => url.startsWith('ads.')), asked.join());
    console.log('OK: ad scripts, frames and requests stay on the TV, also inside a player\'s frame; the rest of the page loads');
    assert.deepEqual(await load(flip), loud);
    assert.deepEqual(await load(() => page.reload()), loud);
    console.log('OK: with blocking off for a site nothing of it is stopped');
  });
  // The choice and the list are still there after a start of the app.
  await run(async ({ page, load, flip }) => {
    assert.deepEqual(await load(() => page.goto(site)), loud);
    assert.deepEqual(await load(() => page.goto(site.replace('film.', 'other.'))), quiet);
    await page.goto(site);
    await page.waitForSelector('html[data-tv-browser="injected"]');
    assert.deepEqual(await load(flip), quiet);
    console.log('OK: the switch is kept for its site alone and works both ways');
  });
  // Site data that was cleared: the page says "on" again, and the rule for it goes.
  await run(async ({ page, worker, load }) => {
    await page.goto(site);
    await page.waitForSelector('html[data-tv-browser="injected"]');
    const sites = () => worker.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).filter(rule => rule.action.type === 'allowAllRequests').length);
    await page.evaluate(() => localStorage.setItem('tvb:blocking', 'off'));
    await page.reload();
    await page.waitForTimeout(700);
    assert.equal(await sites(), 1);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.waitForTimeout(700);
    assert.equal(await sites(), 0);
    assert.deepEqual(await load(() => page.reload()), quiet);
    // As after an update with another list: the first rule, which names the contents, is not the one of this version.
    await worker.evaluate(async () => {
      const [first] = (await chrome.declarativeNetRequest.getDynamicRules()).filter(rule => rule.action.type === 'block');
      await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [first.id], addRules: [{ ...first, id: 5e8, condition: { urlFilter: '||cdn.example^' } }] });
    });
    // How long the browser takes to read its rules again, which it does for each change.
    console.log('A change of the rules takes', await worker.evaluate(async () => {
      const began = performance.now();
      await chrome.declarativeNetRequest.updateDynamicRules({ addRules: [{ id: 9, priority: 1, action: { type: 'block' }, condition: { urlFilter: '||x.test^' } }] });
      return Math.round(performance.now() - began);
    }), 'ms here');
  });
  await run(async ({ page, worker, load }) => {
    assert.deepEqual(await load(() => page.goto(site)), quiet);
    const list = JSON.parse(await readFile(join(ext, 'ads.json'), 'utf8'));
    const ids = await worker.evaluate(async () => (await chrome.declarativeNetRequest.getDynamicRules()).map(({ id }) => id));
    assert.deepEqual(ids.sort((a, b) => a - b), list.map(({ id }) => id));
    console.log('OK: another version\'s list makes way for this one');
  });
} finally {
  server.close();
  await chmod(ext, 0o755);
  await rm(work, { recursive: true, force: true, maxRetries: 3 });
}
