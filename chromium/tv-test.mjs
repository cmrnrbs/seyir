// Serve a closed set of test assets to a single LAN TV for ten minutes. No file browsing or request logs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIPv4 } from 'node:net';

const [host, tv] = process.argv.slice(2);
const local = s => isIPv4(s) && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(s);
if (!local(host) || !local(tv)) throw Error('Specify the local IPv4 addresses of the computer and the TV');
const movie = await readFile(new URL('../dist/seyir-chromium/media/sample.webm', import.meta.url));
const statuses = ['page', 'menu', 'ready', 'player', 'playing', 'frames', 'paused', 'seek', 'ended', 'media-error'];
const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><title>Seyir · Yerel test</title>
<style>
body{margin:0;font:1.9vw system-ui;color:white;background:#090c1a;text-align:center}
h1{font-size:2.4vw;margin:2vh 0 1vh}video{width:66vw;border-radius:12px}p{margin:1vh}
#status{color:#72efda}</style>
<h1>Seyir · Yerel test</h1><p>Sağdaki oynat düğmesini seçin. Kumandada OK ile duraklatabilirsiniz.</p>
<video controls muted playsinline preload="auto" src="/sample.webm"></video>
<p id="status">Video yükleniyor…</p>
<script>
const video = document.querySelector('video'), sent = new Set();
function mark(key) {
  if (sent.has(key)) return;
  sent.add(key);
  fetch('/check/' + key, { method: 'POST' }).catch(() => {});
}
mark('page');
video.addEventListener('loadeddata', () => {
  document.querySelector('#status').textContent = 'Video hazır';
  mark('ready');
});
video.addEventListener('error', () => {
  document.querySelector('#status').textContent = 'Bu cihaz örnek videoyu açamadı.';
  mark('media-error');
});
video.addEventListener('playing', () => mark('playing'));
video.addEventListener('pause', () => { if (!video.ended) mark('paused'); });
video.addEventListener('seeked', () => mark('seek'));
video.addEventListener('ended', () => mark('ended'));
setInterval(() => {
  const ui = document.querySelector('#tvb-ui');
  if (ui) mark('menu');
  if (ui?.hasAttribute('data-playing')) mark('player');
  if (video.currentTime > 1 && video.getVideoPlaybackQuality().totalVideoFrames > 2) mark('frames');
}, 250);
</script></html>`;
const server = createServer((req, res) => {
  const reply = (code, body = '') => { res.statusCode = code; res.end(body); };
  if (req.socket.remoteAddress !== tv || req.headers.host !== host + ':8888') return reply(403);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'");
  if (req.method === 'POST' && req.headers.origin === 'http://' + host + ':8888') {
    const event = statuses.find(name => req.url === '/check/' + name);
    if (!event) return reply(404);
    console.log(event);
    return reply(204);
  }
  if (req.method !== 'GET') return reply(405);
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    console.log('Local page requested');
    return reply(200, html);
  }
  if (req.url !== '/sample.webm') return reply(404);
  res.setHeader('Content-Type', 'video/webm');
  res.setHeader('Accept-Ranges', 'bytes');
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  if (!range) return reply(200, movie);
  const start = Number(range[1]), end = Math.min(Number(range[2] || movie.length - 1), movie.length - 1);
  if (start > end) return reply(416);
  res.setHeader('Content-Range', `bytes ${start}-${end}/${movie.length}`);
  return reply(206, movie.subarray(start, end + 1));
});
server.listen(8888, host, () => console.log('Ready on http://' + host + ':8888'));
setTimeout(() => server.close(), 600000).unref();
