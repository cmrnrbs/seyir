// LG Simulator accepts web apps only. Run the unmodified Seyir extension in a
// separate Mac browser, then stream that viewport into the disposable LG app.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { executablePath, output } from './engine.mjs';
import { startBridge } from './bridge.mjs';
import { startDemo } from './demo.mjs';
import { extensionId } from '../build.mjs';

const checking = process.argv.includes('--check');
const here = fileURLToPath(new URL('.', import.meta.url));
const home = 'chrome-extension://' + extensionId + '/index.html';
const ext = join(output, '../ext');

function simulatorBinary() {
  const found = [];
  for (const dir of [join(homedir(), 'Desktop'), join(homedir(), 'Downloads'), '/Applications']) {
    if (!existsSync(dir)) continue;
    for (const name of readdirSync(dir).filter(s => /^webOS_TV_\d+_Simulator_/.test(s))) {
      const bundle = name.endsWith('.app') ? join(dir, name) : join(dir, name, name + '.app');
      if (existsSync(bundle)) found.push(bundle);
    }
  }
  const app = process.env.WEBOS_SIMULATOR || found.sort().at(-1);
  if (!app) throw Error('Set WEBOS_SIMULATOR to the path of the LG Simulator .app');
  return join(app, 'Contents/MacOS', basename(app, '.app'));
}

const binary = simulatorBinary();
if (!existsSync(executablePath)) throw Error('Run npm run simulator:chromium:setup first');
const temp = await mkdtemp(join(tmpdir(), 'seyir-sim-'));
const app = join(temp, 'app');
const profile = join(temp, 'lg');
let context, bridge, child, closed, demo, following, ending = false;
let finish;
const stopped = new Promise(resolve => { finish = resolve; });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, finish);

try {
  context = await chromium.launchPersistentContext('', {
    executablePath, headless: true, chromiumSandbox: true,
    viewport: null,
    args: ['--enable-automation', '--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
  });
  const page = context.pages()[0] || await context.newPage();
  page.setDefaultTimeout(15000);
  const closing = () => { if (!context.pages().length) finish(); };
  context.on('page', other => other.on('close', closing));
  page.on('close', closing);
  demo = await startDemo();
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', {timeout:8000});
  if (checking) {
    await context.route(/^https?:/, route => {
      const url = new URL(route.request().url());
      return url.origin === 'http://127.0.0.1:' + demo.port ? route.continue() : route.abort();
    });
  }
  const diagnostics = await context.newCDPSession(page);
  const flags = (await diagnostics.send('Browser.getBrowserCommandLine')).arguments;
  const {product} = await diagnostics.send('Browser.getVersion');
  await diagnostics.detach();
  if (flags.includes('--no-sandbox') || !product.includes('/151.')) throw Error('Expected sandboxed Chromium 151');
  await page.goto(home);
  await page.locator('#greeting:not(:empty)').waitFor();
  await page.evaluate(url => localStorage.setItem('tvb:sites', JSON.stringify([{url, name: 'Deneme filmi'}])), 'http://127.0.0.1:' + demo.port + '/');
  await page.reload();
  await page.locator('.tiles .open').waitFor();
  console.log(product + ' · Seyir hazır · Chromium yalıtımı açık');
  bridge = await startBridge(page);
  // The LG window shows the tab in front. The extension knows which one that is.
  const lookAgain = async () => {
    const front = await worker.evaluate(async () => (await chrome.tabs.query({active: true, lastFocusedWindow: true}))[0]?.url).catch(() => null);
    if (front && front !== bridge.shows().url()) {
      const next = context.pages().findLast(candidate => candidate.url() === front);
      if (next) await bridge.follow(next).catch(() => {});
    }
    if (!ending) following = setTimeout(lookAgain, 250);
  };
  void lookAgain();
  await mkdir(app);
  for (const name of ['appinfo.json', 'index.html', 'client.js']) {
    await copyFile(join(here, name), join(app, name));
  }
  await copyFile(join(here, '../../app/icon.png'), join(app, 'icon.png'));
  await writeFile(join(app, 'session.js'), 'const sessionURL = ' + JSON.stringify(bridge.url) + ';\n', {mode:0o600});
  const args = [app, '{}', '--user-data-dir=' + profile, '--disable-backgrounding-occluded-windows'];
  if (checking) args.push('--remote-debugging-port=0');
  child = spawn(binary, args, {stdio:'ignore'});
  closed = once(child, 'exit');
  closed.then(finish, finish);
  const deadline = sleep(45000, null, {ref:false}).then(() => {throw Error('LG app did not draw the local viewport');});
  await Promise.race([deadline, bridge.connected, stopped.then(() => { throw Error('Simulator closed during launch'); })]);
  console.log('LG webOS TV Simulator ilk 1280 × 720 kareyi çizdi.');
  if (checking) {
    const { check } = await import('./check.mjs');
    await check({page, home, profile, demo});
  } else {
    console.log('Çıkmak için simülatörü kapatın veya Ctrl+C kullanın.');
    await stopped;
  }
} finally {
  ending = true;
  clearTimeout(following);
  bridge?.close();
  demo?.close();
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    child.kill();
    await Promise.race([closed, sleep(3500, null, {ref:false})]);
  }
  await context?.close();
  await rm(temp, {recursive:true, force:true, maxRetries:3});
}
