// A verification page is between the viewer and the site: Seyir has to leave it exactly as the site sent it, and be
// back on the page after it. A stand-in page on this computer; nothing here contacts Cloudflare or a real site.
import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { createServer } from 'node:http';
import './build.mjs';

const ext = fileURLToPath(new URL('../dist/seyir-chromium/ext/', import.meta.url));
// Notes everything that is done to the page after its own content, from before any other script runs.
const watch = `<script>
  window.touched = [];
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'attributes') touched.push(m.target.nodeName + ' ' + m.attributeName);
      for (const n of m.addedNodes) if (n.nodeType === 1 && !n.hasAttribute('data-own')) touched.push(n.nodeName + '#' + n.id);
    }
  }).observe(document, { subtree: true, childList: true, attributes: true });
  window.keys = [];
  window.addEventListener('keydown', e => setTimeout(() => keys.push(e.key + (e.defaultPrevented ? ' taken' : '')), 0));
</script>`;
const page403 = (script) => `<!doctype html><html lang="tr"><head data-own>${watch}<title data-own>Bir dakika</title>
${script}</head><body data-own><button data-own id="pass" onclick="document.cookie='passed=1; path=/'; location.reload()">Devam</button></body></html>`;
const server = createServer((req, res) => {
  const html = (status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', ...headers });
    res.end(body);
  };
  if (req.url.startsWith('/cdn-cgi/')) return res.writeHead(200, { 'Content-Type': 'text/javascript' }).end('');
  if (/passed=1/.test(req.headers.cookie ?? '')) return html(200, '<!doctype html><title>Film</title><h1>Film</h1>');
  // The two marks such a page has: a Server-Timing entry, or only the script it loads from the site's own address.
  if (req.url === '/timing') return html(403, page403(''), { 'Server-Timing': 'chlray;desc="local"' });
  if (req.url === '/script') {
    return html(403, page403('<script data-own src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1?ray=local"></script>'));
  }
  return html(403, '<!doctype html><title>Yasak</title><h1>Yasak</h1>');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const site = 'http://127.0.0.1:' + server.address().port;
let context;
try {
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, chromiumSandbox: process.platform === 'darwin',
    viewport: { width: 1280, height: 720 },
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--accept-lang=tr-TR,tr,en-US,en'],
  });
  await context.route('https://**/*', route => route.abort());
  const page = context.pages()[0] ?? await context.newPage();
  page.setDefaultTimeout(6000);
  for (const path of ['/timing', '/script']) {
    await context.clearCookies();
    // Twice: the ordinary app offers its retry on the second check in a row.
    for (const visit of [1, 2]) {
      await page.goto(site + path);
      await page.waitForTimeout(1200);
      await page.mouse.move(100, 1);
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(200);
      const seen = await page.evaluate(() => ({
        touched, keys, focus: document.activeElement.nodeName, styles: document.adoptedStyleSheets.length,
        stored: Object.keys(localStorage).concat(Object.keys(sessionStorage)),
      }));
      assert.deepEqual(seen, { touched: [], keys: ['ArrowDown'], focus: 'BODY', styles: 0, stored: [] }, path + ' visit ' + visit);
    }
    // OK on the page's own control reaches it as the browser sends it.
    await page.locator('#pass').focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('html[data-tv-browser="injected"]');
    assert.equal(await page.title(), 'Film');
    await page.mouse.move(100, 1);
    await page.locator('#tvb-ui .bar').waitFor({ state: 'visible' });
  }
  // An ordinary refusal is no check: the menu has to be there to leave it.
  await context.clearCookies();
  await page.goto(site + '/refused');
  await page.waitForSelector('html[data-tv-browser="injected"]');
  console.log('OK: a verification page is left as it came, and Seyir is back on the page after it');
} finally {
  await context?.close();
  server.close();
}
