// In every frame of a site, players and sign-in boxes in frames included. It adds nothing to the page.
import { followKeyboard } from './keyboard';

// A film does not play on behind another tab: the TV has one video decoder, and the viewer has left. It stays paused
// until the viewer presses play again. worker.js says when. Being hidden is no sign of it: a press on a player often
// opens an ad as well, which is in front until it is closed, and the film that was just started has to play on.
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || !message?.pause) return;
  for (const video of document.querySelectorAll('video')) if (!video.paused) video.pause();
});
followKeyboard();

// A press on a site's player leaves the remote's keys in its frame. Back from there is Back on the page around it,
// which tabs.js would not see; the browser's own would close a page that the start screen opened.
if (window !== window.top) {
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented || event.keyCode !== 27) return;
    event.preventDefault();
    void chrome.runtime.sendMessage('back').catch(() => {});
  });
}
