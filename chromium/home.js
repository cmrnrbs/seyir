import { mailbox } from './mailbox';
import { createDevice } from '../src/shared/account/device';
import { createPlayer } from '../src/inject/video/player';
import { createUi } from '../src/inject/ui';
import { followKeyboard } from './keyboard';

// A check of the TV's decoder with a bundled film. Only a launch that asks for it plays it.
function playSample() {
  const ui = createUi(createDevice(localStorage, 'tv').settings());
  const player = createPlayer(ui, () => document.getElementById('address').focus());
  const video = document.createElement('video');
  video.muted = true;
  video.loop = true;
  video.src = chrome.runtime.getURL('sample.webm');
  video.addEventListener('error', () => {
    if (!video.isConnected) return;
    player.exit();
    ui.toast('Örnek video bu cihazda oynatılamadı.');
  });
  window.addEventListener('keydown', event => {
    if (!player.active()) return;
    event.stopImmediatePropagation();
    if (player.handleKey(event)) event.preventDefault();
  }, true);
  document.body.append(video);
  player.enter(video, true);
}

async function start() {
  globalThis.seyirMailbox = await mailbox(true);
  // A site opens in this tab. The browser is told first: Back from there comes over the site (worker.js).
  globalThis.seyirOpen = url => void chrome.runtime.sendMessage('leaving').catch(() => {}).then(() => location.assign(url));
  // A start screen for a new tab is no start of the app: the page chosen for that does not open again.
  const [arrived, left] = [location.hash === '#tabs', location.hash === '#back'];
  if (arrived || left || location.hash === '#over') {
    sessionStorage.setItem('tvb:started', '1');
    history.replaceState(null, '', location.pathname);
  }
  followKeyboard();
  await import('../src/home/main');
  const { showTabs } = await import('./home-tabs');
  await showTabs({ arrived, left });
  if (location.hash === '#player-test') {
    history.replaceState(null, '', location.pathname);
    playSample();
  }
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
}
void start();
