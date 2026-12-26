// The TV's keyboard under this Chromium, in place of src/shared/keyboard.ts, which is for webOS's own engine.
//
// The browser opens the keyboard itself for OK on a focused text box, before the page sees the key (upstream patches
// 0017 and 0043, and ours in package.py). Two things are left to the page:
// - After a press of the pointer it only allows the keyboard, for a second and a half, and waits for the page to ask.
//   A box asks when a script gives it the focus. A press that focuses it does not, nor does one on a box that has the
//   focus already, as the address box has when the start screen opens.
// - It is not told when the viewer closes the keyboard with Back. It takes the next OK for Enter and hands it to the
//   page, until there has been a moment without the focus in a text box.
import { DIRECTION_OF, isTextField } from '../src/shared/spatial';

const OK = 13;
/** Long enough for the browser to be told that no text box has the focus. */
const UNFOCUSED_MS = 150;

export const enableKeyboard = () => {};
export const watchTyping = () => {};

/** What has the focus, in Seyir's own menu as well. */
function focused() {
  let node = document.activeElement;
  while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
  return node;
}

/** Has the arrows from one text box to the next leave that moment, as from a name to its password. */
function arrowsOpenKeyboard() {
  let waiting = null;
  let timer = 0;
  const restore = () => {
    clearTimeout(timer);
    const field = waiting;
    waiting = null;
    if (field?.isConnected && [null, document.body].includes(document.activeElement)) field.focus({ preventScroll: true });
  };
  window.addEventListener('keydown', event => {
    if (!event.isTrusted) return;
    // A key that comes sooner finds the focus where the viewer sees it.
    if (waiting) restore();
    const left = focused();
    if (!DIRECTION_OF[event.keyCode] || !isTextField(left)) return;
    setTimeout(() => {
      const field = focused();
      if (field === left || !isTextField(field)) return;
      waiting = field;
      field.blur();
      timer = setTimeout(restore, UNFOCUSED_MS);
    });
  }, true);
}

/** Has a press on a text box, and OK after the arrows, bring up the keyboard. */
export function followKeyboard() {
  arrowsOpenKeyboard();
  window.addEventListener('click', event => {
    if (!event.isTrusted || event.button !== 0) return;
    const field = event.composedPath().find(node => node instanceof HTMLElement && isTextField(node));
    if (!field || field.getRootNode().activeElement !== field) return;
    field.blur();
    field.focus({ preventScroll: true });
  }, true);
}

/** OK that reaches a page in an empty text box is no Enter: nothing was typed. The next one opens the keyboard. */
export function okOpensKeyboard(event, field) {
  if (!event.isTrusted || event.keyCode !== OK || event.repeat || !isTextField(field)) return false;
  if (field.value ?? field.textContent) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  field.blur();
  setTimeout(() => {
    if (!document.activeElement || document.activeElement === document.body) field.focus({ preventScroll: true });
  }, UNFOCUSED_MS);
  return true;
}
