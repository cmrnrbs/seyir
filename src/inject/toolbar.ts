// The menu at the top of a page: navigation, address bar, videos, blocking switch.
import { t } from '../shared/i18n';
import { icon } from '../shared/icons';
import { Key } from '../shared/keys';
import { type Direction, focusableElements, moveFocus } from '../shared/spatial';
import { addressToHandOver } from './challenge';
import { button, element, type Ui } from './ui';

export interface Choice {
  label: string;
  icon: 'video' | 'window' | 'link';
  run: () => void;
}

export interface ToolbarOptions {
  ui: Ui;
  blocking: boolean;
  onHome: () => void;
  onReload: () => void;
  onOpen: (address: string) => void;
  onToggleBlocking: () => void;
  onOpenElsewhere: () => void;
  onAddToHome: () => void;
  onHistory: () => void;
  videoChoices: () => Choice[];
}

export function createToolbar({ ui, blocking, onHome, onReload, onOpen, onToggleBlocking, onOpenElsewhere, onAddToHome, onHistory, videoChoices }: ToolbarOptions) {
  const top = element('div', 'top');
  const bar = element('div', 'bar');
  const panel = element('div', 'panel');
  const field = element('div', 'address');
  const address = element('input');
  address.type = 'text';
  address.placeholder = t('common.addressPlaceholder');
  // Lies between the page and the menu while the panel is up. A press beside the panel is meant for the panel: it closes
  // it, and does nothing on the page, where many sites answer any press with an ad. Over an embedded player as well,
  // which would otherwise keep the press to itself.
  const beside = element('div', 'beside');
  top.hidden = true;
  panel.hidden = true;
  beside.hidden = true;
  let byPointer = false;

  const close = () => {
    top.hidden = true;
    panel.hidden = true;
    beside.hidden = true;
    (ui.root.activeElement as HTMLElement | null)?.blur();
  };

  /** The button that brought the panel up, which the Back key gives the focus back to. */
  let opener: HTMLElement | null = null;

  const closePanel = () => {
    panel.hidden = true;
    beside.hidden = true;
    // A menu that the pointer has opened goes when the pointer leaves it, unless something in it has the focus.
    if (byPointer) (ui.root.activeElement as HTMLElement | null)?.blur();
    else (opener ?? videos).focus();
  };
  /** Pressed again, the button that brought the panel up takes it away. */
  const closesPanel = (by: HTMLElement): boolean => {
    if (panel.hidden || opener !== by) return false;
    closePanel();
    return true;
  };
  const showPanel = () => {
    panel.hidden = false;
    beside.hidden = false;
    panel.querySelector('button')?.focus();
  };

  const showVideos = () => {
    opener = videos;
    panel.classList.remove('narrow');
    const choices = videoChoices();
    panel.replaceChildren(
      ...(choices.length
        ? [element('p', '', t('menu.videosHeading')), ...choices.map((choice) => button(choice.label, choice.run, choice.icon))]
        : [element('p', '', t('menu.noVideo'))]),
    );
    showPanel();
  };

  const showMore = () => {
    opener = more;
    panel.classList.add('narrow');
    panel.replaceChildren(
      button(t('menu.tvBrowser'), onOpenElsewhere, 'external'),
      button(t('home.addToHome'), onAddToHome, 'plus'),
      button(t('history.title'), onHistory, 'history'),
    );
    showPanel();
  };

  const tool = (label: string, name: Parameters<typeof icon>[0], onPress: () => void) => {
    const node = button(label, onPress, name);
    node.className = 'tool';
    return node;
  };
  const videos = tool(t('menu.video'), 'video', () => closesPanel(videos) || showVideos());
  const count = element('span', 'badge');
  videos.append(count);
  const more = tool(t('menu.more'), 'more', () => closesPanel(more) || showMore());
  const shield = tool(t(blocking ? 'menu.blockingOn' : 'menu.blockingOff'), blocking ? 'shield' : 'shieldOff', onToggleBlocking);
  if (blocking) shield.classList.add('on');
  field.append(
    icon(location.protocol === 'https:' ? 'lock' : 'globe'),
    address,
    button(t('common.go'), () => onOpen(address.value), 'forward'),
  );
  bar.append(
    tool(t('menu.back'), 'back', () => history.back()),
    tool(t('menu.forward'), 'forward', () => history.forward()),
    tool(t('menu.reload'), 'reload', onReload),
    tool(t('menu.home'), 'home', onHome),
    field,
    videos,
    more,
    shield,
    tool(t('menu.close'), 'close', close),
  );
  address.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.keyCode !== Key.ok) return;
    event.preventDefault();
    onOpen(address.value);
  });
  // Anything else in the bar takes the panel's place. The focus is already on what was pressed.
  bar.addEventListener('click', (event) => {
    if (!event.isTrusted || panel.hidden || event.composedPath().includes(opener!)) return;
    panel.hidden = true;
    beside.hidden = true;
  }, true);
  beside.addEventListener('click', (event) => {
    if (event.isTrusted) closePanel();
  });
  for (const name of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click']) beside.addEventListener(name, (event) => event.stopPropagation());
  top.append(bar, panel);
  ui.root.append(beside, top);

  const open = (pointer = false): void => {
    if (!top.hidden) return;
    ui.attach();
    byPointer = pointer;
    address.value = addressToHandOver();
    top.hidden = false;
    if (!pointer) bar.querySelector('button')?.focus();
  };

  return {
    close,
    isOpen: () => !top.hidden,
    open,
    /** Opens the menu with the list of videos showing. */
    openVideos(): void {
      open();
      showVideos();
    },
    /** The Back key: leaves the video list first, then the menu. */
    back(): void {
      if (panel.hidden) return close();
      byPointer = false;
      closePanel();
    },
    move(direction: Direction): void {
      moveFocus(direction, focusableElements(ui.root), ui.root.activeElement as HTMLElement | null);
    },
    /** A menu opened by the pointer closes again when the pointer leaves it. */
    pointerAt(y: number): void {
      if (byPointer && !top.hidden && panel.hidden && !ui.root.activeElement && y > top.offsetHeight + 120) close();
    },
    setVideoCount(found: number): void {
      count.textContent = found ? String(found) : '';
      videos.setAttribute('aria-label', found ? t('menu.videoCount', { count: found }) : t('menu.video'));
    },
  };
}

export type Toolbar = ReturnType<typeof createToolbar>;
