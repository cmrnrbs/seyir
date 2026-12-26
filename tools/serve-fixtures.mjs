// Serves tests/fixtures. Used by the end-to-end tests and, over the LAN, by the TV probe.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../tests/fixtures', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.svg': 'image/svg+xml',
};
const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self'";

export function startFixtureServer(port = 0, host = '127.0.0.1') {
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(request.url, 'http://fixtures');
      const file = resolve(ROOT, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (!file.startsWith(ROOT + sep)) throw new Error('outside fixtures');
      const body = await readFile(file);
      response.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      response.setHeader('Cache-Control', 'no-store');
      if (pathname === '/challenge.html') {
        response.statusCode = 403;
        response.setHeader('cf-mitigated', 'challenge');
      }
      if (pathname === '/csp.html') response.setHeader('Content-Security-Policy', CSP);
      response.end(body);
    } catch {
      response.statusCode = 404;
      response.end('not found');
    }
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, host, () => done({ server, port: server.address().port }));
  });
}

// Run directly: two ports give two origins, which the iframe test needs.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.TV_TEST_PORT ?? 8080);
  await startFixtureServer(port, '0.0.0.0');
  await startFixtureServer(port + 1, '0.0.0.0');
  console.log(`Test pages on ports ${port} and ${port + 1} (reachable from your local network). Ctrl+C stops.`);
}
