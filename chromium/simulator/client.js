// Runs only inside LG's simulator. Keep the browser page and its credentials out of this renderer.
const screenView = document.querySelector('canvas');
const drawing = screenView.getContext('2d', { alpha: false });
const statusLine = document.getElementById('status');
const frames = new EventSource(sessionURL + '/frames');
let painting = false, next;
async function draw() {
  painting = true;
  try {
    while (next) {
      const frame = new Image();
      frame.src = 'data:image/jpeg;base64,' + next;
      next = null;
      await frame.decode();
      if (frame.naturalWidth !== screenView.width || frame.naturalHeight !== screenView.height) {
        statusLine.textContent = 'Görüntü boyutu eşleşmedi';
        statusLine.hidden = false;
        continue;
      }
      drawing.drawImage(frame, 0, 0, screenView.width, screenView.height);
      statusLine.hidden = true;
      if (!screenView.dataset.frames) {
        void fetch(sessionURL + '/ready', {method:'POST'}).catch(() => {});
      }
      screenView.dataset.frames = String(Number(screenView.dataset.frames || 0) + 1);
    }
  } finally {
    painting = false;
  }
}
frames.onmessage = event => {
  next = event.data;
  if (!painting) void draw();
};
frames.onerror = () => {
  statusLine.textContent = 'Chromium bağlantısı bekleniyor…';
  statusLine.hidden = false;
};

// Keep keydown/keyup in order without queueing a separate request for every pointer motion.
let sending = false;
const pending = [];
async function send(action) {
  if (action.type === 'move' && pending.at(-1)?.type === 'move') pending.pop();
  pending.push(action);
  if (sending) return;
  sending = true;
  try {
    while (pending.length) {
      await fetch(sessionURL + '/input', {
        method: 'POST', body: JSON.stringify(pending.splice(0, 40)), cache: 'no-store',
      });
    }
  } catch {
    pending.length = 0;
  } finally {
    sending = false;
  }
}
screenView.focus();
const special = [13, 19, 27, 37, 38, 39, 40, 403, 404, 412, 413, 415, 417, 461];
for (const type of ['keydown', 'keyup']) {
  window.addEventListener(type, e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (!special.includes(e.keyCode) && e.key?.length !== 1 && !['Tab', 'Backspace', 'Delete', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    send({type, key: e.key, code: e.keyCode, repeat: e.repeat, shift: e.shiftKey});
  }, true);
}
function position(event) {
  const rect = screenView.getBoundingClientRect();
  return {x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height};
}
screenView.addEventListener('pointermove', e => send({type: 'move', ...position(e)}));
screenView.addEventListener('click', e => {
  screenView.focus();
  send({type: 'click', ...position(e)});
});
screenView.addEventListener('wheel', e => {
  e.preventDefault();
  send({type: 'wheel', delta: e.deltaY, ...position(e)});
}, {passive: false});
