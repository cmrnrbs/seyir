// Remote control handling on a page. Order of precedence: TV player, menu, page.
import { Key } from '../shared/keys';
import { okOpensKeyboard } from '../shared/keyboard';
import { DIRECTION_OF, focusableElements, isTextField, moveFocus, staysInField } from '../shared/spatial';
import { allow } from './navigate';
import type { Toolbar } from './toolbar';
import type { Ui } from './ui';
import type { Player } from './video/player';

const LONG_PRESS_MS = 600;

/** Clicks the element focused with the arrow keys. */
function activate(target: HTMLElement): void {
  const link = target.closest<HTMLAnchorElement>('a[href]');
  // A scripted click does not count as the viewer's own navigation, so say it is.
  if (link && /^https?:/.test(link.href)) allow(link.href);
  target.click();
}

interface Parts {
  ui: Ui;
  toolbar: Toolbar;
  player: Player;
  /** Let the browser handle OK on the page's own verification controls. */
  nativeActivation: boolean;
  /** Plays the page's video; false if the video button is not showing. */
  playVideo: () => boolean;
  accent: string;
}

export function installRemote({ ui, toolbar, player, nativeActivation, playVideo, accent }: Parts): void {
  let press: { timer: number; target: HTMLElement | null } | null = null;

  const focusStyle = new CSSStyleSheet();
  focusStyle.replaceSync(
    `html[data-tvb-dpad] :focus { outline: 5px solid ${accent} !important; outline-offset: 3px !important; box-shadow: 0 0 0 11px ${accent}59 !important; }`,
  );
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, focusStyle];

  const consume = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  // Capture phase: keys that are ours whatever the page thinks.
  window.addEventListener(
    'keydown',
    (event) => {
      if (!event.isTrusted) return;
      // A held OK must not go on to press whatever the long press just focused.
      if (event.keyCode === Key.ok && event.repeat) return consume(event);

      if (player.active()) {
        event.stopImmediatePropagation();
        if (player.handleKey(event)) event.preventDefault();
        return;
      }
      if (okOpensKeyboard(event, ui.root.activeElement ?? document.activeElement)) return;
      if (event.keyCode === Key.back) {
        consume(event);
        if (toolbar.isOpen()) toolbar.back();
        else history.back();
        return;
      }
      if (event.keyCode === Key.red) {
        consume(event);
        if (toolbar.isOpen()) toolbar.close();
        else toolbar.open();
        return;
      }
      if (event.keyCode === Key.green) {
        if (playVideo()) consume(event);
        return;
      }
      const direction = DIRECTION_OF[event.keyCode];
      if (direction && toolbar.isOpen() && ui.root.activeElement && !staysInField(ui.root.activeElement, direction)) {
        consume(event);
        toolbar.move(direction);
      }
    },
    true,
  );

  // Bubble phase: only if the page did not use the key itself.
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.defaultPrevented || player.active()) return;
    const ours = ui.root.activeElement as HTMLElement | null;
    const direction = DIRECTION_OF[event.keyCode];

    if (direction) {
      const current = ours ?? (document.activeElement as HTMLElement | null);
      if (staysInField(current, direction)) return;
      event.preventDefault();
      document.documentElement.dataset.tvbDpad = '';
      const candidates = [...focusableElements(document), ...focusableElements(ui.root)];
      if (!moveFocus(direction, candidates, current)) {
        const x = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
        const y = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
        window.scrollBy({ left: x * innerWidth * 0.4, top: y * innerHeight * 0.4 });
      }
    } else if (event.keyCode === Key.ok && !ours && !isTextField(document.activeElement)) {
      // A synthetic click on keyup loses the original keyboard activation.
      if (nativeActivation && document.activeElement && document.activeElement !== document.body) return;
      // Wait for the key to come up to tell a press from a long press.
      event.preventDefault();
      if (press) return;
      press = {
        target: document.activeElement as HTMLElement | null,
        timer: window.setTimeout(() => {
          press = null;
          toolbar.open();
        }, LONG_PRESS_MS),
      };
    }
  });

  window.addEventListener(
    'keyup',
    (event) => {
      if (event.keyCode !== Key.ok || !press) return;
      clearTimeout(press.timer);
      const { target } = press;
      press = null;
      if (target && target !== document.body) activate(target);
      else ui.takeOkAction()?.();
    },
    true,
  );

  window.addEventListener(
    'mousemove',
    (event) => {
      delete document.documentElement.dataset.tvbDpad;
      if (player.active()) return;
      if (event.clientY <= 4) toolbar.open(true);
      else toolbar.pointerAt(event.clientY);
    },
    { capture: true, passive: true },
  );
}
