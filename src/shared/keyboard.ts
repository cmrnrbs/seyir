// The TV's on-screen keyboard (checked on a TV). An app of the normal
// trust level needs nothing for it. An app of trust level "netcast" gets no keyboard until it
// has called NetCast.netCastSystemKeyboardVisible(true).
// After that it comes up when the viewer's keys move the focus into a text box. It does not
// come up for a box the page focused itself, such as one with autofocus, and OK on a box that
// already has the focus can reach the page as Enter instead. Focusing the box again while
// handling that OK brings the keyboard up.
import { Key } from './keys';
import { isTextField } from './spatial';

const typed = new WeakSet<EventTarget>();

/** Allows the TV's keyboard for this page; without the NetCast object (other devices) it does nothing. */
export function enableKeyboard(): void {
  try {
    (window as any).NetCast?.netCastSystemKeyboardVisible?.(true);
  } catch {
    // No keyboard then; the viewer can still use the arrow keys and OK.
  }
}

/** Starts remembering which text boxes the viewer has typed in since they got the focus. */
export function watchTyping(): void {
  const target = (event: Event) => event.composedPath()[0]!;
  window.addEventListener('input', (event) => typed.add(target(event)), true);
  window.addEventListener('focusin', (event) => typed.delete(target(event)), true);
}

/**
 * For OK on a text box the viewer has not typed in yet: brings up the keyboard and uses the key
 * up. Once something was typed, OK is Enter and goes on to the page, as it does from the
 * keyboard's own Done key.
 */
export function okOpensKeyboard(event: KeyboardEvent, field: Element | null): boolean {
  if (!event.isTrusted || event.keyCode !== Key.ok || event.repeat) return false;
  if (!(field instanceof HTMLElement) || !isTextField(field) || typed.has(field)) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  field.blur();
  field.focus();
  return true;
}
