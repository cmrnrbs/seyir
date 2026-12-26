// An update on the TV: the files change where they are and the profile stays. Chromium went on running the worker of
// the version before (0.1.2 to 0.1.3), so the menu's tabs button did nothing.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extensionId } from './build.mjs';

const built = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const server = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end('<!doctype html><title>Sayfa</title><p>Sayfa');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const work = await mkdtemp(join(tmpdir(), 'seyir-upgrade-'));
const ext = join(work, 'ext');
const run = async visit => {
  const context = await chromium.launchPersistentContext(join(work, 'profile'), {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin', viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
  });
  context.setDefaultTimeout(6000);
  try {
    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(home);
    await page.waitForSelector('#greeting:not(:empty)');
    await visit(context, page);
  } finally {
    await context.close();
  }
};
try {
  await cp(built, ext, { recursive: true });
  const manifest = JSON.parse(await readFile(join(ext, 'manifest.json'), 'utf8'));
  await writeFile(join(ext, 'manifest.json'), JSON.stringify({ ...manifest, version: '0.0.1', permissions: ['storage'], background: { service_worker: 'worker.js' } }));
  await writeFile(join(ext, 'worker.js'), 'chrome.runtime.onMessage.addListener(() => {});');
  await run((context, page) => page.waitForTimeout(500));

  await rm(ext, { recursive: true });
  await cp(built, ext, { recursive: true });
  await run(async (context, page) => {
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector('html[data-tv-browser="injected"]');
    await page.mouse.move(640, 300);
    await page.mouse.move(640, 1);
    const opened = context.waitForEvent('page');
    await page.locator('#tvb-ui [data-action="tabs"]').click();
    await (await opened).locator('#tabs .chip').waitFor();
    assert.equal(await (await opened).locator('#tabs .chip .name').textContent(), 'Sayfa');
    // A new permission is in force as well: Chromium's window that offers to translate stays away.
    const [worker] = context.serviceWorkers();
    assert.equal((await worker.evaluate(() => chrome.privacy.services.translationServiceEnabled.get({}))).value, false);
  });
  console.log('OK: the tabs button works after an update of an installed version');
} finally {
  server.close();
  await rm(work, { recursive: true, force: true, maxRetries: 3 });
}
