// Everything we draw on a page lives in one shadow root, so the page's CSS cannot
// restyle it. DOM calls only (no innerHTML) and a constructed stylesheet, so the
// page's Content-Security-Policy does not get in the way.
import { icon, type IconName } from '../shared/icons';
import { ACCENTS, type Settings } from '../shared/settings';
import { CSS } from './styles';

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

/** A button that only reacts to the viewer, not to clicks faked by page scripts. */
export function button(label: string, onPress: () => void, iconName?: IconName): HTMLButtonElement {
  const node = element('button');
  node.type = 'button';
  if (iconName) node.append(icon(iconName));
  node.append(element('span', 'label', label));
  node.addEventListener('click', (event) => {
    if (event.isTrusted) onPress();
  });
  return node;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export function createUi(settings: Settings) {
  const host = document.createElement('div');
  host.id = 'tvb-ui';
  host.dataset.theme = settings.theme;
  host.style.setProperty('--a', ACCENTS[settings.accent].from, 'important');
  host.style.setProperty('--b', ACCENTS[settings.accent].to, 'important');
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];

  const box = element('div', 'toast');
  box.hidden = true;
  root.append(box);

  let timer = 0;
  let okAction: (() => void) | null = null;
  const dismiss = () => {
    box.hidden = true;
    okAction = null;
  };

  // Pages that rebuild their document can drop the host; put it back.
  const attach = () => {
    if (!host.isConnected) document.documentElement.append(host);
  };
  attach();

  function show(message: string, action?: ToastAction, persistent = false) {
    attach();
    clearTimeout(timer);
    okAction = null;
    box.replaceChildren(element('span', '', message));
    box.classList.toggle('persistent', persistent);
    if (action) {
      box.append(
        button(action.label, () => {
          dismiss();
          action.run();
        }),
      );
    }
    box.hidden = false;
  }

  return {
    root,
    attach,
    dismiss,
    /** With onOk, pressing OK on the remote while nothing is focused runs the action. */
    toast(message: string, action?: ToastAction, onOk = false): void {
      show(message, action);
      if (action && onOk) okAction = () => (dismiss(), action.run());
      timer = window.setTimeout(dismiss, action ? 12_000 : 4_000);
    },
    /** Stay available without taking focus or intercepting OK meant for the page. */
    offerRetry(message: string, action: ToastAction): void {
      show(message, action, true);
    },
    takeOkAction: () => (box.hidden ? null : okAction),
  };
}

export type Ui = ReturnType<typeof createUi>;
