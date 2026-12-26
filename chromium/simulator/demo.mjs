// A loopback movie link with a real redirect, an HttpOnly session cookie and
// video byte ranges. It never serves files from the project or the LG bridge.
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

const head = `<!doctype html><html lang="tr"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Seyir · Yerel film</title>
<style>
* {box-sizing:border-box}
body {margin:0;display:grid;place-content:center;min-height:100vh;text-align:center;font:1.55vw/1.45 system-ui;color:#f5f6ff;background:radial-gradient(ellipse at 10% 5%,#271d58,transparent 55%),radial-gradient(ellipse at 90% 90%,#06314a,transparent 50%),#080a15}
h1 {font-size:3.5vw;letter-spacing:-.04em;margin:.2em 0}
p {color:#c2c7de;margin:.5em 0 1.35em}
strong {color:#76e4df;font-size:1.2vw;font-weight:600;letter-spacing:.09em}
a {display:inline-block;border-radius:4em;padding:.85em 2em;font-weight:600;text-decoration:none;color:white;background:linear-gradient(120deg,#7554e3,#147eb4)}
a:focus,a:hover {outline:.2vw solid white;outline-offset:.35vw}
video {display:block;width:60vw;aspect-ratio:16/9;background:#070714;box-shadow:0 0 0 1px #ffffff26;border-radius:1vw}
</style>
<body><main><strong>SEYİR &nbsp; / &nbsp; YEREL TEST</strong>`;

export async function startDemo() {
  const video = await readFile(new URL('../../dist/seyir-chromium/media/sample.webm', import.meta.url));
  const cookie = 'seyir_demo=' + randomUUID();
  const requests = [];
  const server = createServer((req, res) => {
    const end = (status, body = '') => res.writeHead(status).end(body);
    if (req.headers.host !== '127.0.0.1:' + server.address().port || req.method !== 'GET') return end(403);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; frame-ancestors 'none'");
    if (req.url === '/') {
      res.setHeader('Set-Cookie', cookie + '; HttpOnly; Path=/film; SameSite=Lax');
      return end(200, head + '<h1>Örnek film</h1><p>Bağlantıyı açınca Seyir oturumunun korunup korunmadığını görebilirsin.</p><a autofocus href="/film/ac">Filmi aç</a></main>');
    }
    if (!['/film/ac', '/film/izle', '/film/klip.webm'].includes(req.url)) return end(404);
    if (!req.headers.cookie?.split('; ').includes(cookie)) return end(403, head + '<h1>Oturum bulunamadı</h1><a href="/">Başa dön</a>');
    if (requests.length < 12) requests.push(req.url);
    if (req.url === '/film/ac') {
      res.setHeader('Location', '/film/izle');
      return end(302);
    }
    if (req.url === '/film/izle') {
      return end(200, head + '<h1>Oturum korundu</h1><p>Videoyu tam ekran açmak için sağdaki oynat düğmesini seç.</p><video controls muted playsinline preload="auto" src="/film/klip.webm#t=0.5"></video></main>');
    }
    res.setHeader('Content-Type', 'video/webm');
    res.setHeader('Accept-Ranges', 'bytes');
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (!range) return end(200, video);
    const start = Number(range[1]);
    const last = Math.min(Number(range[2] || video.length - 1), video.length - 1);
    if (start > last) return end(416);
    res.setHeader('Content-Range', 'bytes ' + start + '-' + last + '/' + video.length);
    res.setHeader('Content-Length', last - start + 1);
    return end(206, video.subarray(start, last + 1));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    port: server.address().port, requests,
    close() { server.close(); server.closeAllConnections(); },
  };
}
