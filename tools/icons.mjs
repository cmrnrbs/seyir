// Renders the TV app's icons and splash screen, and the phone app's icons, from design/logo.svg. The PNGs
// are committed, so a build needs no browser: run `npm run icons` after changing the logo.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const logo = `data:image/svg+xml;base64,${readFileSync(`${root}design/logo.svg`).toString('base64')}`;
const mark = (size) => `<img src="${logo}" width="${size}" height="${size}" style="display:block">`;

const browser = await chromium.launch();
const page = await browser.newPage();

async function render(file, width, height, body) {
  await page.setViewportSize({ width, height });
  await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;overflow:hidden">${body}`);
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  await page.screenshot({ path: `${root}${file.includes('/') ? file : `app/${file}`}`, omitBackground: true });
}

await render('icon.png', 80, 80, mark(80));
await render('largeIcon.png', 130, 130, mark(130));
// LG's store wants the two sizes above. The app with its own Chromium is not for that store, and the TV's own menu
// shows icons bigger.
await render('chromium/icon.png', 400, 400, mark(400));
await render(
  'splash.png',
  1920,
  1080,
  `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:48px;height:1080px;background:#0a0c18;color:#f5f6ff;font:700 112px/1 system-ui">${mark(320)}<span>Seyir</span></div>`,
);
// The phone app. Phones cut the corners of an icon themselves, so it is square and opaque there; Android
// builds its icon from a background, a mark inside the middle two thirds, and a one-colour mark.
if (existsSync(`${root}mobile`)) {
  const source = readFileSync(`${root}design/logo.svg`, 'utf8');
  const asUrl = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  const square = asUrl(source.replace(/ rx="112"/g, ''));
  const ground = asUrl(source.replace(/ rx="112"/g, '').replace(/<path[^>]*\/>/g, ''));
  const shape = asUrl(source.replace(/<rect[^>]*\/>/g, ''));
  const image = (url, size) => `<img src="${url}" width="${size}" height="${size}" style="display:block">`;
  const centred = (url, box, size) => `<div style="width:${box}px;height:${box}px;display:grid;place-items:center">${image(url, size)}</div>`;

  await render('mobile/assets/icon.png', 1024, 1024, image(square, 1024));
  await render('mobile/assets/splash-icon.png', 1024, 1024, image(logo, 1024));
  await render('mobile/assets/android-icon-background.png', 512, 512, image(ground, 512));
  await render('mobile/assets/android-icon-foreground.png', 512, 512, centred(shape, 512, 340));
  await render('mobile/assets/android-icon-monochrome.png', 432, 432, centred(shape, 432, 288));
}
await browser.close();
