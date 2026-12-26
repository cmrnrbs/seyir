// Moving a film to another spot. First on a stand-in for the TV's decoder, which the Mac does not have: it does with the
// pictures what upstream's patch 0023 and the launcher do. Then on a film in Chromium, with Seyir's own player.
import { chromium } from 'playwright';
import * as esbuild from 'esbuild';
import { strict as assert } from 'node:assert';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import './build.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const ext = join(here, '../dist/seyir-chromium/ext');
const clip = await readFile(join(here, '../dist/seyir-chromium/media/sample.webm'));
const bundle = async (entry, name) => (await esbuild.build({ entryPoints: [join(here, entry)], bundle: true, write: false, format: 'iife', globalName: name })).outputFiles[0].text;
const [ours, plain] = await Promise.all([bundle('playback.js', 'ours'), bundle('../src/inject/video/playback.ts', 'plain')]);

/** A film at 25 pictures a second on the TV. `speed`: how many old pictures a second its decoder gets through. */
function tv({ gap, speed, load }) {
  const video = document.createElement('div');
  document.body.append(video);
  const now = () => performance.now() / 1000;
  const say = type => setTimeout(() => video.dispatchEvent(new Event(type)));
  let paused = false, muted = false, seeking = false, base = 100, wall = now(), sentTo = 100, sent = 0, flowing = true;
  let queue = [], openAt = 0, shown = 100;
  const clock = () => Math.min(base + (paused || seeking ? 0 : now() - wall), sentTo + 0.3);
  const settle = () => { base = clock(); wall = now(); };
  const log = [];
  setInterval(() => {
    // Sending: everything up to 0.15 s ahead of the clock at once, and nothing while paused.
    if (!paused && !seeking && flowing) while (queue.next <= clock() + 0.15) { queue.push(queue.next); sentTo = Math.max(sentTo, queue.next); queue.next += 0.04; sent++; }
    // Showing: a picture that is late follows the one before it as fast as the decoder goes.
    if (now() >= openAt + load) for (let n = 0; n < speed / 100 && queue.length && queue[0] <= clock(); n++) shown = queue.shift();
    log.push({ at: now(), shown, muted, covered: !!window.root?.querySelector('.shade:not([hidden])') });
  }, 10);
  queue.next = 100;
  Object.defineProperties(video, {
    paused: { get: () => paused }, seeking: { get: () => seeking }, ended: { value: false }, error: { value: null },
    muted: { get: () => muted, set(on) { if (on !== muted) { muted = on; say('volumechange'); } } },
    currentTime: { get: clock, set(time) {
      settle(); seeking = true; base = time; queue = []; queue.next = Infinity; sentTo = time; say('seeking');
      setTimeout(() => { queue = [time - gap]; queue.next = time - gap + 0.04; sent++; openAt = now(); wall = now(); seeking = false; say('seeked'); }, 300);
    } },
  });
  video.getVideoPlaybackQuality = () => ({ totalVideoFrames: sent });
  video.play = async () => { if (paused) { settle(); paused = false; wall = now(); say('play'); } };
  video.pause = () => { if (!paused) { settle(); paused = true; say('pause'); } };
  window.heard = [];
  for (const type of ['play', 'pause', 'volumechange']) video.addEventListener(type, () => heard.push(type));
  return Object.assign(video, { log, stall: on => { flowing = !on; } });
}
/** The longest stretch of film that ran by, uncovered, faster than a film does. */
const raced = log => {
  let worst = 0, run = 0;
  for (let i = 1; i < log.length; i++) {
    const step = log[i].shown - log[i - 1].shown;
    run = !log[i].covered && step > 0 ? run + step - (log[i].at - log[i - 1].at) : log[i].covered ? 0 : Math.max(0, run - (log[i].at - log[i - 1].at));
    if (step < 0 || step > 30) run = 0;
    worst = Math.max(worst, run);
  }
  return worst;
};

const server = createServer((req, res) => {
  if (req.url === '/klip.webm') {
    const [, from = 0, to = clip.length - 1] = /bytes=(\d+)-(\d+)?/.exec(req.headers.range ?? '') ?? [];
    const body = clip.subarray(Number(from), Number(to) + 1);
    res.writeHead(206, { 'Content-Type': 'video/webm', 'Accept-Ranges': 'bytes', 'Content-Length': body.length, 'Content-Range': `bytes ${from}-${to}/${clip.length}` });
    return res.end(body);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>Film</title><video src="/klip.webm" style="width:640px;height:360px"></video><script>
    window.heard = [];
    for (const type of ['play', 'pause', 'volumechange']) document.querySelector('video').addEventListener(type, () => heard.push(type));
  </script>`);
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const profile = await mkdtemp(join(tmpdir(), 'seyir-playback-'));
const browser = await chromium.launchPersistentContext(profile, {
  channel: 'chromium', headless: true, viewport: { width: 1280, height: 720 },
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en', '--autoplay-policy=no-user-gesture-required'],
});
try {
  /** Plays on the stand-in, moves to 200 s, and says what came of it. */
  const onTv = async (which, set, steps = '') => {
    const page = await browser.newPage();
    await page.evaluate(`${ours}; ${plain}; window.ours = ours; window.plain = plain; window.tv = ${tv}; window.raced = ${raced}`);
    const result = await page.evaluate(`(async () => {
      const rest = ms => new Promise(done => setTimeout(done, ms));
      const host = document.body.appendChild(document.createElement('div'));
      window.root = host.attachShadow({ mode: 'open' });
      const video = tv(${JSON.stringify(set)});
      const film = ${which}.createPlayback(video, root, () => {});
      await rest(300);
      video.log.length = 0;
      ${steps || 'video.currentTime = 200; await rest(6500);'}
      const { log } = video;
      const back = log.findLast(entry => entry.covered)?.at ?? 0;
      return { raced: raced(log), covered: back && back - log[0].at, paused: video.paused, says: film.paused(), muted: video.muted, time: video.currentTime, shown: log.at(-1).shown, heard,
        quiet: log.filter(entry => entry.covered && entry.shown > 199).every(entry => entry.muted), left: !!root.querySelector('.shade:not([hidden])'), extra: window.extra };
    })()`);
    await page.close();
    return result;
  };
  // At the same time, as each plays for some seconds.
  const far = { gap: 6, speed: 100, load: 0.4 };
  const [before, after, slow, near, paused, stopped, twice, stalled] = await Promise.all([
    onTv('plain', far),
    onTv('ours', far),
    onTv('ours', { gap: 6, speed: 60, load: 0.4 }),
    onTv('ours', { gap: 0.2, speed: 100, load: 0.4 }),
    // Moved while paused, and started later.
    onTv('ours', far, `film.pause(); await rest(100); video.currentTime = 200; await rest(1000);
      window.extra = [film.paused(), video.paused, !!root.querySelector('.shade:not([hidden])')]; await film.play(); await rest(5000);`),
    // Paused by the viewer while it is being moved.
    onTv('ours', far, 'video.currentTime = 200; await rest(600); film.pause(); await rest(5500);'),
    onTv('ours', far, 'video.currentTime = 150; await rest(900); video.currentTime = 200; await rest(6000);'),
    // The network does not keep up: covered until the film is there.
    onTv('ours', far, `video.stall(true); video.currentTime = 200; await rest(2500);
      window.extra = [film.paused(), !!root.querySelector('.shade:not([hidden])')]; video.stall(false); await rest(5000);`),
  ]);
  assert.ok(before.raced > 4, 'The stand-in should show the film racing without us: ' + JSON.stringify(before));
  for (const [name, now] of Object.entries({ after, slow, near, paused, twice, stalled })) {
    assert.ok(now.raced < 0.5, name + ' raced: ' + JSON.stringify(now));
    assert.deepEqual([now.paused, now.says, now.muted, now.left, now.quiet], [false, false, false, false, true], name + JSON.stringify(now));
    assert.ok(now.time > 200.3 && Math.abs(now.shown - now.time) < 0.5, name + JSON.stringify(now));
  }
  assert.deepEqual(after.heard, []);
  assert.ok(near.covered < 1.3, 'A short wait where there is little to show: ' + near.covered);
  assert.ok(after.covered < 4 && after.time < 204, JSON.stringify(after));
  assert.deepEqual(paused.extra, [true, true, false]);
  assert.deepEqual(paused.heard, ['pause', 'play']);
  assert.deepEqual([stopped.paused, stopped.says, stopped.muted, stopped.left, stopped.heard], [true, true, false, false, ['pause']]);
  assert.deepEqual(stalled.extra, [false, true]);
  console.log(`OK: on the stand-in for the TV the film raced through ${before.raced.toFixed(1)} s, and now waits covered for ${after.covered.toFixed(1)} s (${near.covered.toFixed(1)} s with little to show)`);

  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/film`);
  await page.locator('video').click();
  await page.locator('video').evaluate(v => v.play());
  await page.locator('#tvb-ui .toast button').first().click();
  await page.locator('#tvb-ui .progress').waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => { heard.length = 0; });
  const line = await page.locator('#tvb-ui .progress').boundingBox();
  await page.mouse.click(line.x + line.width * 0.6, line.y);
  await page.locator('#tvb-ui .shade:not([hidden])').waitFor();
  await page.waitForTimeout(350);
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
  await page.locator('#tvb-ui .shade').waitFor({ state: 'hidden' });
  const state = () => page.locator('video').evaluate(v => ({ paused: v.paused, muted: v.muted, share: v.currentTime / v.duration, heard }));
  const film = await state();
  assert.deepEqual([film.paused, film.muted, film.heard], [false, false, []]);
  assert.ok(Math.abs(film.share - 0.6) < 0.05, JSON.stringify(film));
  // Leaving in the middle of it leaves the film as it was: playing, with its sound.
  await page.mouse.click(line.x + line.width * 0.3, line.y);
  await page.locator('#tvb-ui .shade:not([hidden])').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#tvb-ui .player').waitFor({ state: 'detached' });
  await page.waitForTimeout(400);
  const left = await state();
  assert.deepEqual([left.paused, left.muted, await page.locator('#tvb-ui .shade').count()], [false, false, 0]);
  console.log('OK: in Seyir\'s player the film goes on from the new spot with its sound, and the page is not told of the wait');
} finally {
  await browser.close();
  server.close();
  await rm(profile, { recursive: true, force: true });
}
