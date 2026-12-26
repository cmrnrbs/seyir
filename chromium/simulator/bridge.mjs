// Only the disposable LG app knows the per-launch URL. No local files or DevTools
// endpoints are served here. Pages visited in the other renderer never see it.
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';

const names = new Map([
  [8, 'Backspace'], [9, 'Tab'], [13, 'Enter'], [19, 'Pause'], [27, 'Escape'],
  [35, 'End'], [36, 'Home'], [37, 'ArrowLeft'], [38, 'ArrowUp'], [39, 'ArrowRight'],
  [40, 'ArrowDown'], [46, 'Delete'], [403, 'ColorF0Red'], [404, 'ColorF1Green'],
  [412, 'MediaRewind'], [413, 'MediaStop'], [415, 'MediaPlay'], [417, 'MediaFastForward'],
]);

export const size = {width: 1280, height: 720};

async function dispatch(page, session, action) {
  const { type, key, x, y, delta } = action;
  // On the TV Chromium receives the remote's Back as Escape.
  const code = action.code === 461 ? 27 : action.code;
  if (type === 'keyup' || type === 'keydown') {
    if (!Number.isInteger(code) || code < 0 || code > 511) return;
    const printable = typeof key === 'string' && key.length === 1 && key >= ' ' && !names.has(code);
    if (!printable && !names.has(code)) return;
    const text = code === 13 ? '\r' : printable ? key : undefined;
    await session.send('Input.dispatchKeyEvent', {
      type: type === 'keyup' ? 'keyUp' : text ? 'keyDown' : 'rawKeyDown',
      key: names.get(code) ?? key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code,
      text: type === 'keydown' ? text : undefined, modifiers: action.shift ? 8 : 0,
      autoRepeat: Boolean(action.repeat),
    });
    return;
  }
  if (![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) return;
  const { width, height } = size;
  const left = Math.min(width - 1, Math.floor(width * x));
  const top = Math.min(height - 1, Math.floor(height * y));
  if (type === 'click') await page.mouse.click(left, top);
  if (type === 'move' || type === 'wheel') await page.mouse.move(left, top);
  if (type === 'wheel' && Number.isFinite(delta)) await page.mouse.wheel(0, Math.max(-1500, Math.min(1500, delta)));
}

export async function startBridge(first) {
  /** The tab on screen, and the connection that films it. */
  let page = first, session;
  const prefix = '/' + randomBytes(24).toString('hex');
  const streams = new Map();
  let ready;
  const connected = new Promise(resolve => { ready = resolve; });
  let latest, settleTimer, lastFrame = 0;
  function push(response) {
    if (!latest || response.writableNeedDrain || streams.get(response) === latest) return;
    streams.set(response, latest);
    response.write(latest);
  }
  function paint(data) {
    lastFrame = performance.now();
    latest = 'data: ' + data + '\n\n';
    for (const response of streams.keys()) push(response);
  }
  // Screencast can drop the last frame of a paused seek. Refresh once when
  // input and rendering have both gone quiet, without polling a playing video.
  function settle() {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(async () => {
      if (performance.now() - lastFrame < 120 || !streams.size || resizing) return;
      const previous = lastFrame, filmed = session;
      const shot = await filmed.send('Page.captureScreenshot', {format:'jpeg', quality:88}).catch(() => null);
      if (shot && previous === lastFrame && filmed === session) paint(shot.data);
    }, 450);
  }
  // Chrome's toolbar changes height when switching between an extension and
  // a web page. Match the actual compositor surface, including after a redirect.
  // An emulated viewport alone can report 720 while delivering only 663 rows.
  let resizing = false;
  async function resize() {
    if (resizing) return;
    resizing = true;
    try {
      const {windowId, bounds} = await session.send('Browser.getWindowForTarget');
      const {cssVisualViewport: view} = await session.send('Page.getLayoutMetrics');
      const width = Math.round(bounds.width + size.width - view.clientWidth);
      const height = Math.round(bounds.height + size.height - view.clientHeight);
      if (bounds.width !== width || bounds.height !== height) {
        await session.send('Browser.setWindowBounds', {windowId, bounds: {width, height}});
      }
    } finally {
      resizing = false;
    }
  }
  /** Turns the picture and the remote to another tab. */
  async function follow(next) {
    const opened = await next.context().newCDPSession(next);
    const left = session;
    page = next;
    session = opened;
    await left?.detach().catch(() => {});
    opened.on('Page.screencastFrame', ({data, sessionId, metadata}) => {
      opened.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
      if (session !== opened) return;
      if (metadata.deviceWidth !== size.width || metadata.deviceHeight !== size.height) {
        resize().catch(() => {});
        return;
      }
      paint(data);
    });
    await resize();
    await opened.send('Page.startScreencast', {format: 'jpeg', quality: 88, everyNthFrame: 1});
    settle();
  }
  await follow(first);

  const server = createServer(async (req, res) => {
    const end = status => res.writeHead(status).end();
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'null')) return end(403);
    res.setHeader('Access-Control-Allow-Origin', 'null');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' && req.url === prefix + '/frames') {
      res.writeHead(200, {'Content-Type': 'text/event-stream'});
      streams.set(res, null);
      res.on('drain', () => push(res));
      res.once('close', () => streams.delete(res));
      push(res);
      res.flushHeaders();
      return;
    }
    if (req.method === 'POST' && req.url === prefix + '/ready' && streams.size > 0) {
      ready();
      return end(204);
    }
    if (req.method !== 'POST' || req.url !== prefix + '/input') return end(404);
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) return end(413);
      }
      const actions = JSON.parse(body);
      if (!Array.isArray(actions) || actions.length > 40) return end(400);
      for (const action of actions) await dispatch(page, session, action);
      settle();
      end(204);
    } catch {
      end(400);
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  return {
    url: 'http://' + host + prefix, connected, follow, shows: () => page,
    close() {
      clearTimeout(settleTimer);
      server.close();
      server.closeAllConnections();
    },
  };
}
