// Makes what a release of the app with its own Chromium needs, from the package itself: the manifest that the Homebrew
// Channel reads, the file for the central apps repository (webosbrew/apps-repo) and a repository of our own that can be
// added in the Homebrew Channel. Nothing is uploaded: you do that.
//
//   python3 chromium/package.py
//   node tools/release.mjs --repo OWNER/NAME [--ipk file] [--out dir]
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

function option(name) {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
}

const repo = option('repo');
if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
  console.error('Usage: node tools/release.mjs --repo OWNER/NAME [--ipk file] [--out dir]');
  process.exit(1);
}

const { version: current } = JSON.parse(readFileSync(join(root, 'chromium/manifest.json'), 'utf8'));
const ipk = resolve(option('ipk') ?? join(root, 'dist/seyir-chromium', `io.github.cmrnrbs.seyir_${current}_arm.ipk`));

// The id and the version come from the package, so that the manifest cannot tell of another one.
const control = execFileSync('tar', ['-xzOf', '-', 'control'], { input: execFileSync('ar', ['-p', ipk, 'control.tar.gz']), encoding: 'utf8' });
const field = (name) => new RegExp(`^${name}: (.+)$`, 'm').exec(control)[1];
const id = field('Package');
const version = field('Version');
if (version !== current) {
  console.error(`The package is ${version}, but chromium/manifest.json says ${current}: package it again.`);
  process.exit(1);
}

const page = `https://github.com/${repo}`;
const raw = `https://raw.githubusercontent.com/${repo}`;
const bytes = readFileSync(ipk);
const ipkName = `${id}_${version}_arm.ipk`;
const manifest = {
  id,
  version,
  type: 'native',
  title: 'Seyir',
  appDescription: 'Web browser made for the TV remote, with ad, pop-up and cookie banner blocking and a TV player',
  iconUri: `${raw}/main/chromium/icon.png`,
  sourceUrl: page,
  rootRequired: false,
  ipkUrl: `${page}/releases/download/v${version}/${ipkName}`,
  ipkHash: { sha256: createHash('sha256').update(bytes).digest('hex') },
  ipkSize: bytes.length,
};

// 80 characters at most, a rule of the central repository.
const short = 'Browser made for the TV remote: blocks ads and cookie banners, has a TV player';
// Markdown for the central repository, and the same text as HTML for our own.
const intro = [
  'A web browser made for the sofa: everything works with the arrow keys, OK and Back, and with the Magic Remote pointer. No root needed.',
];
const points = [
  'A start screen with your own sites, open tabs, recent pages, search and history.',
  'Blocks ads, pop-ups and cookie banners. One press turns it off for a site. The blocking is lighter than that of a desktop ad blocker.',
  'Plays a page’s video full screen with controls made for the remote.',
  'A menu on every page: hold OK, or move the pointer to the top edge.',
  'Dark and light themes, and six languages: English, Turkish, German, French, Spanish and Russian.',
  'No ads, no analytics, no account needed.',
];
const notes = [
  ['Security note', 'the TV’s system lacks what Chromium’s sandbox needs, so the browser runs without its sandbox, and sites share a process. A malicious site that exploits a browser bug could read your logins and cookies for other sites. Seyir does not save passwords. Do not sign in to important accounts or enter payment details in it.'],
  ['Engine', `the browser engine is [WebOS-Chromium](https://github.com/sarahahzub/WebOS-Chromium) by sarahahzub, Chromium 151. Seyir adds its own interface to it.`],
  ['Tried on', 'an LG OLED C6 (webOS 26). It is meant for webOS 24 and later; reports from other models are welcome. No DRM video (Netflix, Prime Video and the like).'],
  ['Made with AI', 'the code was written with coding agents, mainly Claude Code.'],
];
const source = `Source, privacy policy and bug reports: [github.com/${repo}](${page})`;
const indent = (text) => text.split('\n').map((line) => (line ? `  ${line}` : '')).join('\n');
const markdown = [...intro, points.map((line) => `- ${line}`).join('\n'), ...notes.map(([title, text]) => `**${title}:** ${text}`), source].join('\n\n');
const link = (text) => text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
const html = [
  ...intro.map((line) => `<p>${line}</p>`),
  `<ul>\n${points.map((line) => `<li>${line}</li>`).join('\n')}\n</ul>`,
  ...notes.map(([title, text]) => `<p><strong>${title}:</strong> ${link(text)}</p>`),
  `<p>${link(source)}</p>`,
].join('\n');

const out = resolve(option('out') ?? join(root, 'dist/release'));
mkdirSync(join(out, 'webosbrew'), { recursive: true });
const manifestName = `${id}.manifest.json`;
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

// To attach to the release.
writeFileSync(join(out, manifestName), json(manifest));
if (join(out, ipkName) !== ipk) copyFileSync(ipk, join(out, ipkName));

// packages/<id>.yml of webosbrew/apps-repo. Its rules are in that repository's README.
const pictures = [['start', 'Start screen'], ['menu', 'The menu on a page'], ['player', 'TV player']];
writeFileSync(join(out, `${id}.yml`), `title: ${manifest.title}
iconUri: ${manifest.iconUri}
manifestUrl: ${page}/releases/latest/download/${manifestName}
category: internet
pool: main
shortDescription: "${short}"
description: |
${indent(markdown)}
requirements:
  webosRelease: '>=9.0'
screenshots:
${pictures.map(([name, caption]) => `  - url: ${raw}/v${version}/docs/screenshots/${name}.png\n    caption: ${caption}`).join('\n')}
`);

// Our own repository, for the source tree: Homebrew Channel > Settings > Add repository.
writeFileSync(join(out, 'webosbrew/description.html'), `${html}\n`);
writeFileSync(join(out, 'webosbrew/apps.json'), json({
  paging: { page: 1, count: 1, maxPage: 1, itemsTotal: 1 },
  packages: [{
    id,
    title: manifest.title,
    iconUri: manifest.iconUri,
    manifest,
    shortDescription: short,
    fullDescriptionUrl: `${raw}/main/webosbrew/description.html`,
  }],
}));

console.log(`${out}
  ${ipkName}  (sha256 ${manifest.ipkHash.sha256})
  ${manifestName}
      attach both to the release tagged v${version}
  webosbrew/
      belongs in the source tree, on main, once the release is out
  ${id}.yml
      packages/${id}.yml in webosbrew/apps-repo`);
