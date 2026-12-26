// Opens an app folder in the webOS TV Simulator with its user script injected.
// The simulator ignores webOSUserScripts, so this does the injecting over the
// debugging protocol, the way the TV's web app manager is expected to.
// Usage: node tools/simulator.mjs [appDir]   (default: dist/app)
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wrapLikeWebOS } from './webos-inject.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const appDir = resolve(process.argv[2] ?? join(root, 'dist/app'));
const scriptFile = join(appDir, 'webOSUserScripts/userScript.js');
const port = Number(process.env.WEBOS_DEBUG_PORT ?? 9333);

/** The newest simulator found in the usual places, or WEBOS_SIMULATOR (its .app). */
function findSimulator() {
  if (process.env.WEBOS_SIMULATOR) return process.env.WEBOS_SIMULATOR;
  const found = [];
  for (const base of [join(homedir(), 'Desktop'), join(homedir(), 'Downloads'), '/Applications']) {
    for (const folder of readdirSync(base).filter((name) => /^webOS_TV_\d+_Simulator_/.test(name))) {
      const inside = folder.endsWith('.app') ? base : join(base, folder);
      const app = join(inside, folder.endsWith('.app') ? folder : `${folder}.app`);
      if (existsSync(app)) found.push(app);
    }
  }
  return found.sort().at(-1);
}

const simulator = findSimulator();
if (!simulator) throw new Error('webOS TV Simulator not found; set WEBOS_SIMULATOR to its .app');
if (!existsSync(scriptFile)) throw new Error(`no user script at ${scriptFile}; run "npm run build" first`);

const binary = join(simulator, 'Contents/MacOS', simulator.split('/').at(-1).replace(/\.app$/, ''));
// Its own data folder, so that it can run next to a simulator that is already open.
const child = spawn(
  binary,
  [
    appDir,
    '{}',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${join(tmpdir(), 'tvb-simulator')}`,
    // Keep painting when other windows cover it, or screenshots over the debugging port hang.
    '--disable-backgrounding-occluded-windows',
  ],
  { stdio: 'ignore' },
);
child.on('exit', () => process.exit(0));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill());

const attached = new Set();

// The simulator's remote control fakes key events in page script (isTrusted false),
// which the app rightly ignores. Send them again as real input, as a TV would.
// Only for this development tool: a page could use the same door.
const REMOTE_KEYS = [13, 19, 37, 38, 39, 40, 403, 404, 412, 413, 415, 417, 461];
const KEY_NAMES = { 13: 'Enter', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
const KEY_BRIDGE = `for (const type of ['keydown', 'keyup']) window.addEventListener(type, (event) => {
  if (event.isTrusted || !${JSON.stringify(REMOTE_KEYS)}.includes(event.keyCode)) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  window.__tvbKey(type + ' ' + event.keyCode);
}, true);`;

function attach(target) {
  attached.add(target.id);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const send = (method, params) => (socket.send(JSON.stringify({ id: ++id, method, params })), id);
  socket.onopen = () => {
    const source = readFileSync(scriptFile, 'utf8');
    send('Page.enable');
    send('Runtime.enable');
    if (!target.url.includes('app.asar')) {
      send('Runtime.addBinding', { name: '__tvbKey' });
      send('Page.addScriptToEvaluateOnNewDocument', { source: KEY_BRIDGE });
      send('Runtime.evaluate', { expression: KEY_BRIDGE });
    }
    send('Page.addScriptToEvaluateOnNewDocument', { source: wrapLikeWebOS(source) });
    // The page that is already open.
    send('Runtime.evaluate', { expression: source });
    // The simulator's arrow and OK buttons reach the app only once its screen has been
    // clicked. Do that here, in an empty corner.
    if (!target.url.includes('app.asar')) {
      setTimeout(() => {
        for (const type of ['mousePressed', 'mouseReleased']) {
          send('Input.dispatchMouseEvent', { type, x: 1900, y: 1060, button: 'left', clickCount: 1 });
        }
        // The click took the focus away from the start page's address box.
        send('Runtime.evaluate', { expression: "document.querySelector('[autofocus]')?.focus()" });
      }, 1500);
    }
  };
  socket.onmessage = ({ data }) => {
    const { method, params } = JSON.parse(data);
    if (method === 'Runtime.bindingCalled' && params.name === '__tvbKey') {
      const [type, code] = params.payload.split(' ');
      const keyCode = Number(code);
      send('Input.dispatchKeyEvent', {
        type: type === 'keyup' ? 'keyUp' : keyCode === 13 ? 'keyDown' : 'rawKeyDown',
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode,
        key: KEY_NAMES[keyCode],
        // Enter only presses the focused button when it also types a line break.
        text: keyCode === 13 && type === 'keydown' ? '\r' : undefined,
      });
    }
    if (method === 'Page.frameNavigated' && !params.frame.parentId) console.log(`page: ${params.frame.url}`);
    if (method === 'Runtime.exceptionThrown') {
      const { exceptionDetails: details } = params;
      console.log(`error: ${details.exception?.description ?? details.text} (${details.url ?? '?'})`);
    }
  };
  socket.onclose = () => attached.delete(target.id);
}

console.log(`Simulator started with ${appDir}. Ctrl+C closes it.`);
setInterval(async () => {
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`)
    .then((response) => response.json())
    .catch(() => []);
  for (const target of targets) {
    // The script does nothing outside http(s), so the simulator's own windows are safe.
    if (['page', 'webview'].includes(target.type) && target.webSocketDebuggerUrl && !attached.has(target.id)) attach(target);
  }
}, 300);
