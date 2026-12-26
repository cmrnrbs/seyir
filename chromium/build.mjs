// Builds the extension of the app with its own Chromium. Does not touch dist/app or the web app's manifest.
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const outdir = resolve(root, 'dist/seyir-chromium/ext');
const read = path => readFile(path, 'utf8');
const manifest = JSON.parse(await read(resolve(here, 'manifest.json')));
const digest = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex');
export const extensionId = Array.from(digest.slice(0, 32), d => String.fromCharCode(97 + parseInt(d, 16))).join('');
const replace = (s, from, to) => {
  if (s.split(from).length !== 2) throw new Error('Check Chromium adapter against upstream source: ' + from);
  return s.replace(from, () => to);
};

// Keep the production entry points unchanged. Adapt only the webOS-dependent calls in memory.
const platform = {
  name: 'seyir-chromium',
  setup(build) {
    build.onLoad({ filter: /src\/(home\/main|inject\/(index|toolbar|challenge|remote)|shared\/(keys|icons))\.ts$/ }, async ({ path }) => {
      let contents = await read(path);
      if (path.endsWith('/home/main.ts')) {
        contents = replace(contents, 'const system = (window as any).webOSSystem ?? (window as any).PalmSystem;\nconst mailbox:',
          'const system = globalThis.seyirMailbox;\nconst mailbox:');
        contents = replace(contents, 'location.assign(address)', 'globalThis.seyirOpen(address)');
        contents = replace(contents, 'function siteButton(', 'export function siteButton(');
        // The start screen's own use of Back is not the browser's as well. With nothing left to close here, it is.
        contents = replace(contents, '} else if (event.keyCode === Key.back) {',
          '} else if (event.keyCode === Key.back) {\n    if (!blocked.hidden || !dialog.hidden || trail.length > 1 || editing) event.preventDefault();');
        contents = replace(contents, 'else window.close();', '');
        contents = replace(contents, "import { enableKeyboard,", "import { word } from '../../chromium/words';\nimport { enableKeyboard,");
        contents = replace(contents, "element('p', 'about', t('about.filters')),", "element('p', 'about', word('isolation')),\n      element('p', 'about', t('about.filters')),");
      } else if (path.endsWith('/inject/index.ts')) {
        contents = replace(contents, 'start(takeBridge());', 'start(globalThis.seyirMailbox);');
        contents = replace(contents, "import { go, goHome } from './navigate';",
          "import { go } from './navigate';\nimport { watchTabs } from '../../chromium/tabs';\nconst goHome = () => chrome.runtime.sendMessage('home');");
        // The browser stops the ad requests, so it has to know the site's switch before the page loads again.
        contents = replace(contents, '      reload();\n    },\n    onOpenElsewhere',
          "      void chrome.runtime.sendMessage({ action: 'blocking', on: !blocking }).catch(() => {}).then(reload);\n    },\n    onOpenElsewhere");
        contents = replace(contents, '  enableWheelScroll();\n', '  enableWheelScroll();\n  watchTabs({ ui, matcher, blocking });\n');
      } else if (path.endsWith('/inject/challenge.ts')) {
        // content.js asks this before it starts anything.
        contents = replace(contents, 'function isChallengePage()', 'export function isChallengePage()');
      } else if (path.endsWith('/inject/remote.ts')) {
        // Back outside our menu is the page's, then the browser's or tabs.js's.
        contents = replace(contents, 'consume(event);\n        if (toolbar.isOpen()) toolbar.back();\n        else history.back();',
          'if (!toolbar.isOpen()) return;\n        consume(event);\n        toolbar.back();');
      } else if (path.endsWith('/shared/keys.ts')) {
        // The TV's Chromium turns the remote's Back into Escape (upstream patch 0017).
        contents = replace(contents, 'back: 461,', 'back: 27,');
      } else if (path.endsWith('/shared/icons.ts')) {
        contents = replace(contents, "  more: 'M", "  tabs: 'M11 8.5h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 8.5 18v-7A2.5 2.5 0 0 1 11 8.5ZM15.5 5.6a2.1 2.1 0 0 0-2.1-2.1H6A2.5 2.5 0 0 0 3.5 6v7.4a2.1 2.1 0 0 0 2.1 2.1',\n  more: 'M");
      } else {
        contents = replace(contents, "button(t('menu.tvBrowser'), onOpenElsewhere, 'external'),", '');
        contents = replace(contents, "import { button, element, type Ui } from './ui';",
          "import { button, element, type Ui } from './ui';\nimport { backButton, tabsButton } from '../../chromium/tabs';");
        contents = replace(contents, "tool(t('menu.back'), 'back', () => history.back()),", "tool(t('menu.back'), 'back', backButton(close)),");
        contents = replace(contents, '    videos,\n    more,', '    videos,\n    tabsButton(tool, close),\n    more,');
      }
      return { contents, loader: 'ts' };
    });
    // This engine hands pages no service bridge, and the history goes through the extension's own storage. What it lacks
    // is Chromium's sandbox.
    build.onLoad({ filter: /src\/home\/privacy\.ts$/ }, async ({ path }) => {
      let contents = await read(path);
      contents = replace(contents, "import type { Language } from '../shared/i18n';", "import type { Language } from '../shared/i18n';\nimport { ENGINE, SANDBOX, SWITCHED } from '../../chromium/words';");
      contents = replace(contents, 'new Date(2026, 11, 21)', 'new Date(2026, 11, 26)');
      contents = replace(contents, '    parts.stored,\n', '    { ...parts.stored, text: [...parts.stored.text, ENGINE[language], SWITCHED[language]] },\n');
      contents = replace(contents, '    parts.sites,\n    parts.device,\n', '    { ...parts.sites, text: parts.sites.text.slice(0, 1) },\n    SANDBOX[language],\n');
      return { contents, loader: 'ts' };
    });
    build.onLoad({ filter: /src\/shared\/keyboard\.ts$/ }, async () => ({ contents: await read(resolve(here, 'keyboard.js')), loader: 'js', resolveDir: here }));
    build.onLoad({ filter: /src\/inject\/video\/playback\.ts$/ }, async () => ({ contents: await read(resolve(here, 'playback.js')), loader: 'js', resolveDir: here }));
    build.onLoad({ filter: /app\/appinfo\.json$/ }, () => ({
      contents: JSON.stringify({ id: 'io.github.cmrnrbs.seyir', title: manifest.name, version: manifest.version }),
      loader: 'json',
    }));
  },
};
/** The ad list as rules for the browser (requests.js), and a number that stands for its contents. */
async function adRules() {
  const [base, easylist] = await Promise.all(['base', 'easylist'].map(async name => JSON.parse(await read(resolve(root, `filters/${name}.json`)))));
  // Google's player for ads in films. A site's own player waits for it and does not start without it. The ads that it
  // asks for are stopped on their way, and then the film begins.
  const needed = ['imasdk.googleapis.com'];
  const hosts = [...new Set([...base.hosts, ...easylist.hosts])].filter(host => !needed.includes(host)).sort();
  const rules = [
    { priority: 1, action: { type: 'block' }, condition: { requestDomains: hosts, domainType: 'thirdParty' } },
    ...easylist.allowed.map(condition => ({ priority: 2, action: { type: 'allow' }, condition })),
  ];
  // Rules of the viewer's sites count from 1 (requests.js). These are far above them.
  const first = 0x10000000 + parseInt(createHash('sha256').update(JSON.stringify(rules)).digest('hex').slice(0, 7), 16);
  return { first, rules: rules.map((rule, index) => ({ id: first + index, ...rule })) };
}
async function build() {
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
const sample = resolve(root, 'dist/seyir-chromium/media/sample.webm');
const recorded = await stat(sample).catch(() => null);
if (!recorded?.size || recorded.mtimeMs < (await stat(resolve(here, 'sample.mjs'))).mtimeMs) {
  await import('./sample.mjs');
}
await cp(sample, resolve(outdir, 'sample.webm'));
const ads = await adRules();
await writeFile(resolve(outdir, 'ads.json'), JSON.stringify(ads.rules));
const options = {
  absWorkingDir: here, outdir, bundle: true, target: 'chrome120', format: 'iife', legalComments: 'none',
  define: { __ACCOUNT_URL__: '""', __ADS__: String(ads.first) }, plugins: [platform],
};
await esbuild.build({ ...options, entryPoints: ['home.js', 'content.js', 'every-frame.js'] });
// Chromium keeps the worker it has seen at an address, also when an update brings another one. A worker that has
// changed therefore gets a name of its own.
const [{ contents: worker }] = (await esbuild.build({ ...options, entryPoints: ['worker.js'], write: false })).outputFiles;
manifest.background.service_worker = `worker-${createHash('sha256').update(worker).digest('hex').slice(0, 8)}.js`;
await writeFile(resolve(outdir, manifest.background.service_worker), worker);
for (const name of ['logo.svg', 'THIRD-PARTY.txt']) await cp(resolve(root, 'app', name), resolve(outdir, name));
await writeFile(resolve(outdir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
let html = await read(resolve(root, 'app/index.html'));
html = replace(html, '<html lang="tr"', '<html lang="tr" translate="no"');
await writeFile(resolve(outdir, 'index.html'), html);
await writeFile(resolve(outdir, 'home.css'), await read(resolve(root, 'app/home.css')) + `
.open-tabs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .7rem 1.1rem; }
.tab { display: flex; align-items: center; gap: .4rem; min-width: 0; }
.tab .chip { flex: 1; }
/* One that grew would cover the button beside it. */
.tab button:focus { transform: none; }
.tab .round { flex: none; width: 2.4rem; height: 2.4rem; }
`);
}
// Tests that run side by side share one build: SEYIR_BUILT=1 leaves it as it is.
if (!process.env.SEYIR_BUILT) await build();
console.log('chrome-extension://' + extensionId + '/index.html');
