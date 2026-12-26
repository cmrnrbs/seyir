// The pictures of the app's page in the Homebrew Channel and of the README, from the same build as on the TV, drawn on
// this computer. The sites in them are made up.  node chromium/screenshots.mjs
import { chromium } from 'playwright';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extensionId } from './build.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ext = join(root, 'dist/seyir-chromium/ext');
const home = `chrome-extension://${extensionId}/index.html`;
const size = { width: 1920, height: 1080 };
const work = await mkdtemp(join(tmpdir(), 'seyir-pictures-'));

const scene = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" style="position:absolute;inset:0;width:100%;height:100%">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1f52"/><stop offset=".55" stop-color="#c75b7a"/><stop offset="1" stop-color="#ffc27a"/></linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9806f"/><stop offset=".25" stop-color="#4a4a86"/><stop offset="1" stop-color="#11163a"/></linearGradient>
  </defs>
  <rect width="1600" height="900" fill="url(#sky)"/><circle cx="1060" cy="500" r="92" fill="#ffe3b0"/>
  <path d="M0 540 L170 470 L330 520 L520 430 L700 540 Z" fill="#5a3a68" opacity=".8"/>
  <rect y="540" width="1600" height="360" fill="url(#sea)"/>
  <g fill="#ffe3b0" opacity=".55"><rect x="985" y="560" width="150" height="6" rx="3"/><rect x="1010" y="590" width="100" height="6" rx="3"/><rect x="960" y="625" width="200" height="7" rx="3"/><rect x="1020" y="665" width="80" height="7" rx="3"/></g>
  <g class="boat"><path d="M690 330 V600" stroke="#fff" stroke-width="7"/><path d="M702 340 Q860 480 846 574 L702 574 Z" fill="#fff"/><path d="M678 380 Q620 500 566 574 L678 574 Z" fill="#fff" opacity=".78"/><path d="M548 604 H862 Q836 668 770 668 H634 Q572 668 548 604 Z" fill="#20183f"/></g>
</svg>`;
const film = `<!doctype html><style>body{margin:0}.boat{animation:s 24s linear}@keyframes s{from{transform:translateX(-130px)}to{transform:translateX(190px)}}</style>${scene}`;
const page = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title><link rel="icon" href="/icon.svg">
<style>body{margin:0;font:22px/1.6 system-ui;background:#f6f3ee;color:#22242e}main{max-width:1240px;margin:0 auto;padding:150px 40px 80px}h1{font-size:62px;line-height:1.1;margin:0 0 18px}
.lead{color:#5b5f70;margin:0 0 34px}.pic{position:relative;height:560px;border-radius:22px;overflow:hidden}video{width:100%;height:100%;object-fit:cover;display:block}</style>${body}`;
const icon = (letter, from, to) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#g)"/><text x="64" y="88" font-family="system-ui" font-size="70" font-weight="700" fill="#fff" text-anchor="middle">${letter}</text></svg>`;
const article = page('Three days along the coast', `<main><h1>Three days along the coast</h1><p class="lead">A small boat, no plan and a thermos of tea. Notes from the end of the season.</p><div class="pic">${scene}</div><p>We left the harbour before the sun was up. By noon the wind had turned, and with it our plans for the day.</p></main>`);
const sites = {
  'sailing.example': { name: 'Sailing Notes', icon: icon('S', '#2f6bff', '#22b8f0'), body: article },
  'films.example': { name: 'Open Film Club', icon: icon('F', '#ff7a59', '#d6336c'), body: page('Evening Sail', '<main><h1>Evening Sail</h1><p class="lead">A short film, free to watch.</p><div class="pic"><video src="/film.webm" muted loop></video></div></main>') },
  'news.example': { name: 'Morning Paper', icon: icon('M', '#343a40', '#868e96'), body: page('Morning Paper', '<main><h1>Morning Paper</h1></main>') },
  'kitchen.example': { name: 'Kitchen Garden', icon: icon('K', '#2f9e44', '#94d82d'), body: page('Bread without a mixer', '<main><h1>Bread without a mixer</h1></main>') },
  'radio.example': { name: 'Night Radio', icon: icon('N', '#7048e8', '#e64980'), body: page('Night Radio', '<main><h1>Night Radio</h1></main>') },
};

// The film: a recording of the scene.
const recorder = await chromium.launch();
const recording = await recorder.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: work, size: { width: 1280, height: 720 } } });
const stage = await recording.newPage();
await stage.setContent(film);
await stage.waitForTimeout(18_000);
await recording.close();
const movie = await readFile(await stage.video().path());
await recorder.close();

const context = await chromium.launchPersistentContext(join(work, 'profile'), {
  channel: 'chromium', headless: true, viewport: size,
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=en-GB,en,en-US', '--autoplay-policy=no-user-gesture-required'],
});
try {
  await context.route('https://**/*', route => {
    const { hostname, pathname } = new URL(route.request().url());
    const site = sites[hostname];
    if (!site) return route.abort();
    if (pathname === '/icon.svg') return route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: site.icon });
    if (pathname === '/film.webm') return route.fulfill({ contentType: 'video/webm', body: movie });
    return pathname === '/' ? route.fulfill({ contentType: 'text/html', body: site.body }) : route.fulfill({ status: 404, body: '' });
  });
  const shoot = async (tab, name) => {
    await tab.waitForTimeout(700);
    await tab.screenshot({ path: join(root, 'docs/screenshots', name + '.png') });
  };
  const start = context.pages()[0] ?? await context.newPage();
  await start.goto(home);
  await start.evaluate(list => localStorage.setItem('tvb:sites', JSON.stringify(list)), Object.entries(sites).map(([host, { name }]) => ({ url: `https://${host}/`, name, icon: `https://${host}/icon.svg` })));
  // Visits, for the history and the tabs. A new tab starts on the start screen.
  const visit = async host => {
    const tab = await context.newPage();
    await tab.goto(home);
    await tab.goto(`https://${host}/`);
    await tab.waitForTimeout(1500);
    return tab;
  };
  await (await visit('kitchen.example')).close();
  await (await visit('news.example')).close();
  const reading = await visit('sailing.example');
  const watching = await visit('films.example');
  await start.reload();
  await start.bringToFront();
  await shoot(start, 'start');

  await reading.bringToFront();
  await reading.mouse.move(900, 400);
  await reading.mouse.move(900, 1);
  await reading.locator('#tvb-ui .bar').getByRole('button', { name: 'More', exact: true }).click();
  await shoot(reading, 'menu');

  await watching.bringToFront();
  await watching.locator('video').evaluate(video => video.play());
  await watching.locator('#tvb-ui .toast button').first().click();
  await watching.waitForTimeout(6000);
  await watching.mouse.move(960, 500);
  await shoot(watching, 'player');
  console.log('docs/screenshots: start, menu, player');
} finally {
  await context.close();
  await rm(work, { recursive: true, force: true });
}
