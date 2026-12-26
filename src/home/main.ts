// The start screen: address bar, the viewer's sites, recent pages, the history and the settings.
import app from '../../app/appinfo.json';
import { createDevice } from '../shared/account/device';
import { groupByDay, type Range, RANGES, rangeStart, type Visit } from '../shared/history';
import { type Mailbox, openMailbox, readBox, type Report, writeBox } from '../shared/handoff';
import { launchedWith, linkIn } from '../shared/link';
import { AUTHOR } from '../shared/about';
import { icon, type IconName } from '../shared/icons';
import { LANGUAGES, locale, type MessageKey, resolveLanguage, richText, setLanguage, t } from '../shared/i18n';
import { iconSources, isVector, WANTED } from '../shared/icon';
import { enableKeyboard, okOpensKeyboard, watchTyping } from '../shared/keyboard';
import { Key } from '../shared/keys';
import { ACCENTS, ENGINES, type Settings, THEMES } from '../shared/settings';
import { type Site, siteName } from '../shared/sites';
import { DIRECTION_OF, focusableElements, moveFocus, staysInField } from '../shared/spatial';
import { bridgeClass, openInBrowserApp } from '../shared/luna';
import { resolveInput, withoutChallengeParams } from '../shared/url';
import { enableWheelScroll } from '../shared/wheel';
import { accountView, openAccount, statusLine } from './account';
import { button, element } from './dom';
import { PRIVACY_UPDATED, privacyParts } from './privacy';
import { checkSafety, type Safety } from './safety';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const address = $<HTMLInputElement>('#address');
const edit = $<HTMLButtonElement>('#edit');
const openSettings = $<HTMLButtonElement>('#open-settings');
const dialog = $('#dialog');
const nameField = $<HTMLInputElement>('#site-name');
const urlField = $<HTMLInputElement>('#site-url');

// What the viewer keeps here; every change is marked, so that an account can take it to the phone.
const device = createDevice(localStorage, 'tv');
const { sites, history } = device;
// What the start screen used to keep as its recent pages is part of the history now.
try {
  const old: unknown = JSON.parse(localStorage.getItem('tvb:recent') ?? 'null');
  if (Array.isArray(old)) history.add(old.map((url, index) => ({ url, title: '', at: Date.now() - index * 1000 })));
  localStorage.removeItem('tvb:recent');
} catch {
  // An unreadable list is left alone.
}

let settings = device.settings();
setLanguage(resolveLanguage(settings.language));
/** While on, pressing a site changes it instead of opening it. */
let editing = false;

for (const slot of document.querySelectorAll<HTMLElement>('[data-icon]')) slot.prepend(icon(slot.dataset.icon as IconName));

/** Writes the texts that index.html leaves to the language in use. */
function applyStaticText(): void {
  document.documentElement.lang = resolveLanguage(settings.language);
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    node.replaceChildren(...richText(t(node.dataset.i18n as MessageKey)));
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n-aria]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nAria as MessageKey));
  }
  for (const node of document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) {
    node.placeholder = t(node.dataset.i18nPlaceholder as MessageKey);
  }
}
applyStaticText();

/** The header stays put while the page scrolls under it; once it does, it gets a background of its own. */
const header = document.querySelector('header')!;
const markScrolled = () => header.classList.toggle('stuck', window.scrollY > 2);
window.addEventListener('scroll', markScrolled, { passive: true });

function applyTheme(): void {
  const root = document.documentElement;
  root.dataset.theme = settings.theme;
  root.style.setProperty('--a', ACCENTS[settings.accent].from);
  root.style.setProperty('--b', ACCENTS[settings.accent].to);
}

function saveSettings(patch: Partial<Settings>): void {
  const before = settings.language;
  settings = device.saveSettings(patch);
  applyTheme();
  publishLook();
  if (settings.language !== before) changeLanguage();
  render();
  changed();
}

// Whether sites may be opened here at all (see safety.ts). Asked once, and every way to a site waits for it.
const blocked = $('#blocked');
let safety = checkSafety();
let blockedReturn: HTMLElement | null = null;

/** The line on the start screen that says sites are not opened on this TV. */
function showSafety(state: Safety): void {
  const banner = $('#safety-banner');
  banner.hidden = state === 'safe';
  banner.textContent = state === 'exposed' ? t('safety.banner') : state === 'unknown' ? t('safety.unknown') : '';
}
void safety.then(showSafety);

function open(url: string): void {
  // Older entries and links from a phone may still carry a temporary check token.
  const address = withoutChallengeParams(url);
  void safety.then((state) => (state === 'safe' ? location.assign(address) : showBlocked(address, state)));
}

function closeBlocked(): void {
  blocked.hidden = true;
  (blockedReturn?.isConnected && !blockedReturn.closest('[hidden]') ? blockedReturn : address).focus();
}

/** Says why a page was not opened, and offers what can still be done with it. */
function showBlocked(url: string, state: Safety): void {
  if (blocked.hidden) blockedReturn = document.activeElement as HTMLElement | null;
  $('#blocked-title').textContent = t('safety.title');
  $('#blocked-why').textContent = t(state === 'exposed' ? 'safety.why' : 'safety.unknown');
  $('#blocked-address').textContent = url;
  const notice = $('#blocked .notice');
  notice.textContent = '';
  const elsewhere = button(
    t('tv.openIn'),
    () => void openInBrowserApp(bridgeClass(), url).then((taken) => (taken ? closeBlocked() : (notice.textContent = t('tv.failed')))),
    '',
    'external',
  );
  const retry = button(
    t('safety.retry'),
    () => {
      safety = checkSafety();
      void safety.then(showSafety);
      closeBlocked();
      open(url);
    },
    '',
    'reload',
  );
  const actions = state === 'unknown' ? [retry, elsewhere] : [elsewhere];
  actions[0]!.classList.add('primary');
  $('#blocked .actions').replaceChildren(...actions, button(t('common.close'), closeBlocked, 'cancel'));
  blocked.hidden = false;
  actions[0]!.focus();
}

const hueOf = (host: string) => String([...host].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 360, 0));

/** Icon addresses that did not load: a redraw does not ask them again. */
const deadIcons = new Set<string>();
/** The icon that was settled on for a site, with its width, so that a redraw has it at once. */
const settledIcons = new Map<string, { source: string; width: number }>();
/** Below this many pixels an icon is a dot on a TV, or a blur. The letter is sharp. */
const LEGIBLE = 24;

/**
 * A site's icon, over the letter and colour that every site has: from the first of the places it may be
 * where it is big enough to be sharp, or else the biggest there is. Where none loads (the site is gone, or
 * asks for a login), the letter shows.
 */
function addIcon(node: HTMLElement, url: string, known: string | undefined): void {
  const key = `${url}\n${known ?? ''}`;
  const sources = iconSources(url, known).filter((source) => !deadIcons.has(source));
  const settled = settledIcons.get(key);
  if (!sources.length && !settled) return;
  const image = element('img', 'favicon');
  image.alt = '';
  let best = 0;
  const show = (source: string, width: number) => {
    best = width;
    image.src = source;
    // Its own size on this screen, which the styles do not go beyond.
    if (Number.isFinite(width)) image.style.setProperty('--own', `${width / devicePixelRatio}px`);
    else image.style.removeProperty('--own');
    node.classList.add('has-icon');
  };
  // Tried out of sight, so that a small icon stays up while a bigger one is looked for.
  const attempt = new Image();
  const next = () => {
    const source = best >= WANTED ? undefined : sources.shift();
    if (source) attempt.src = source;
    else if (best) settledIcons.set(key, { source: image.src, width: best });
    else image.remove();
  };
  attempt.addEventListener('load', () => {
    const width = isVector(attempt.src) ? Infinity : attempt.naturalWidth;
    if (width < LEGIBLE) deadIcons.add(attempt.src);
    else if (width > best) show(attempt.src, width);
    next();
  });
  attempt.addEventListener('error', () => {
    deadIcons.add(attempt.src);
    next();
  });
  node.prepend(image);
  // One that was settled on is in memory: a redraw shows no letter in between.
  if (settled) show(settled.source, settled.width);
  else next();
}

/** A tile or chip for a site: its name, its first letter and a colour of its own. */
function siteButton(site: Site, className: string, label: string, onPress: () => void): HTMLButtonElement {
  const node = element('button', className);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  node.dataset.initial = [...site.name][0]!.toUpperCase();
  const host = siteName(site.url);
  node.style.setProperty('--hue', hueOf(host));
  // An unnamed site shows its host, with any path on a line of its own.
  const slash = host.indexOf('/');
  const unnamed = site.name === host;
  const name = unnamed && slash > 0 ? host.slice(0, slash) : site.name;
  const sub = unnamed ? (slash > 0 ? host.slice(slash) : '') : host;
  node.append(element('span', 'name', name), element('span', 'path', sub));
  addIcon(node, site.url, site.icon);
  node.addEventListener('click', onPress);
  return node;
}

function render(): void {
  const tiles = sites.all().map((site) =>
    siteButton(site, 'open', editing ? t('home.editSite', { name: site.name }) : site.name, () => (editing ? editSite(site) : open(site.url))),
  );
  const add = button(t('home.addSite'), () => addSite(), 'add', 'plus');
  $('#favourites').classList.toggle('editing', editing);
  $('#favourites .tiles').replaceChildren(...tiles, ...(sites.full() ? [] : [add]));
  edit.hidden = tiles.length === 0;
  edit.replaceChildren(icon(editing ? 'check' : 'edit'), editing ? t('home.editDone') : t('home.edit'));

  const visited = history.all().slice(0, 6);
  $('#recent').hidden = !settings.showRecent || visited.length === 0;
  $('#recent .chips').replaceChildren(
    ...visited.map((visit) => {
      const name = visit.title || siteName(visit.url);
      return siteButton({ url: visit.url, name, ...(visit.icon ? { icon: visit.icon } : {}) }, 'chip', name, () => open(visit.url));
    }),
  );
}

// The box for adding and changing a site.

let returnFocus: HTMLElement | null = null;

function closeDialog(focus: HTMLElement | null = returnFocus): void {
  dialog.hidden = true;
  (focus?.isConnected ? focus : address).focus();
}

interface DialogAction {
  label: string;
  run: () => void;
  className?: string;
  icon?: IconName;
}

function showDialog(title: string, site: Partial<Site>, actions: DialogAction[]): void {
  returnFocus = document.activeElement as HTMLElement | null;
  $('#dialog-title').textContent = title;
  $('#dialog-notice').textContent = '';
  nameField.value = site.name ?? '';
  urlField.value = site.url ?? '';
  $('#dialog .actions').replaceChildren(
    ...actions.map((action) => button(action.label, action.run, action.className, action.icon)),
    button(t('dialog.cancel'), () => closeDialog(), 'cancel'),
  );
  dialog.hidden = false;
}

/** The address as typed in the box, or null after saying what is wrong. */
function dialogUrl(): string | null {
  const url = resolveInput(urlField.value, ENGINES[settings.search].url);
  if (!url) {
    $('#dialog-notice').textContent = t('dialog.needAddress');
    urlField.focus();
  }
  return url ? withoutChallengeParams(url) : null;
}

/** Focuses a site's tile after the list was redrawn. */
function focusSite(url: string): void {
  const index = sites.all().findIndex((site) => site.url === url);
  const tiles = document.querySelectorAll<HTMLElement>('#favourites .tiles button');
  (tiles[index] ?? tiles[tiles.length - 1] ?? address).focus();
}

function addSite(site: Partial<Site> = {}): void {
  if (sites.full()) return;
  showDialog(t('dialog.addTitle'), site, [
    {
      label: t('dialog.add'),
      className: 'primary',
      icon: 'plus',
      run() {
        const url = dialogUrl();
        if (!url) return;
        sites.add(url, nameField.value);
        changed();
        closeDialog();
        render();
        focusSite(url);
      },
    },
  ]);
  // On a TV, focusing a text box opens the keyboard: only do that when it is needed.
  $<HTMLButtonElement>(site.url ? '#dialog .primary' : '#site-url').focus();
}

function editSite(site: Site): void {
  const move = (step: -1 | 1) => () => {
    sites.move(site.url, step);
    changed();
    closeDialog();
    render();
    focusSite(site.url);
  };
  showDialog(t('dialog.editTitle'), site, [
    {
      label: t('dialog.save'),
      className: 'primary',
      icon: 'check',
      run() {
        const url = dialogUrl();
        if (!url) return;
        sites.update(site.url, url, nameField.value);
        changed();
        closeDialog();
        render();
        focusSite(url);
      },
    },
    { label: t('dialog.moveLeft'), icon: 'left', run: move(-1) },
    { label: t('dialog.moveRight'), icon: 'right', run: move(1) },
    {
      label: t('dialog.remove'),
      className: 'danger',
      icon: 'trash',
      run() {
        const index = sites.all().findIndex((item) => item.url === site.url);
        sites.remove(site.url);
        changed();
        if (!sites.all().length) editing = false;
        closeDialog();
        render();
        // Stay where we were, so several can be removed in a row.
        const tiles = document.querySelectorAll<HTMLElement>('#favourites .open');
        (tiles[Math.min(index, tiles.length - 1)] ?? address).focus();
      },
    },
  ]);
  $<HTMLButtonElement>('#dialog .primary').focus();
}

// Settings.

function row(label: string, note: string, control: HTMLElement): HTMLElement {
  const node = element('div', 'row');
  const text = element('div', '', label);
  if (note) text.append(element('small', '', note));
  node.append(text, control);
  return node;
}

function choices<K extends keyof Settings>(label: string, key: K, options: [Settings[K], string][], note = ''): HTMLElement {
  const group = element('div', 'choices');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const option = button(text, () => {
      saveSettings({ [key]: value });
      for (const other of group.children) other.setAttribute('aria-pressed', String(other === option));
    });
    option.setAttribute('aria-pressed', String(settings[key] === value));
    option.dataset.choice = `${key}:${String(value)}`;
    if (key === 'accent') {
      const accent = ACCENTS[value as Settings['accent']];
      option.classList.add('swatch');
      option.style.setProperty('--from', accent.from);
      option.style.setProperty('--to', accent.to);
    }
    group.append(option);
  }
  return row(label, note, group);
}

/** The options of a choice whose names are texts: theme.dark, accent.ocean and so on. */
const named = <K extends string>(prefix: string, map: Record<K, unknown>) =>
  (Object.keys(map) as K[]).map((value) => [value, t(`${prefix}.${value}` as MessageKey)] as [K, string]);
const engines = () => (Object.entries(ENGINES) as [keyof typeof ENGINES, { label: string }][]).map(([value, item]) => [value, item.label] as [keyof typeof ENGINES, string]);

function actionButtons(...buttons: HTMLElement[]): HTMLElement {
  const node = element('div', 'action-buttons');
  node.append(...buttons);
  return node;
}

function section(title: string, ...rows: HTMLElement[]): HTMLElement {
  const node = element('section', 'group');
  node.append(element('h3', '', title), ...rows);
  return node;
}

function drawSettings(): void {
  const startPage = element('form', 'choices');
  const field = element('span', 'field');
  const input = element('input');
  input.id = 'start-page';
  input.type = 'text';
  input.autocomplete = 'off';
  input.placeholder = t('settings.startPagePlaceholder');
  input.value = settings.startPage;
  field.append(input);
  const save = element('button', '', t('settings.save'));
  save.type = 'submit';
  startPage.append(field, save);
  startPage.addEventListener('submit', (event) => {
    event.preventDefault();
    const url = input.value.trim() ? resolveInput(input.value, ENGINES[settings.search].url) : '';
    saveSettings({ startPage: url ?? '' });
    input.value = settings.startPage;
  });

  const fact = (label: string, value: string) => row(label, '', element('span', 'value', value));
  const languages: [Settings['language'], string][] = [['auto', t('language.auto')], ...(Object.entries(LANGUAGES) as [Settings['language'], string][])];
  const onOff = (on: string, off: string): [boolean, string][] => [
    [true, on],
    [false, off],
  ];

  $('#options').replaceChildren(
    ...(account ? [accountSection()] : []),
    section(
      t('settings.look'),
      choices(t('settings.theme'), 'theme', named('theme', THEMES)),
      choices(t('settings.accent'), 'accent', named('accent', ACCENTS)),
      choices(t('settings.language'), 'language', languages),
    ),
    section(t('settings.search'), choices(t('settings.engine'), 'search', engines())),
    section(t('settings.onSites'), element('p', 'about', t('settings.onSitesNote'))),
    section(
      t('settings.homeScreen'),
      choices(t('settings.showRecent'), 'showRecent', onOff(t('settings.show'), t('settings.hide'))),
      row(t('settings.startPage'), t('settings.startPageNote'), startPage),
    ),
    section(
      t('settings.privacy'),
      choices(t('settings.recordHistory'), 'recordHistory', onOff(t('settings.on'), t('settings.off')), t('settings.recordHistoryNote')),
      row(t('privacy.title'), t('privacy.note'), privacyButton()),
      row(
        t('settings.history'),
        t('settings.historyNote'),
        actionButtons(button(t('settings.history'), () => showScreen('history'), '', 'history'), button(t('settings.clear'), () => showScreen('clear'), '', 'trash')),
      ),
    ),
    section(
      t('settings.about'),
      fact(t('about.app'), 'Seyir'),
      fact(t('about.version'), app.version),
      fact(t('about.developer'), AUTHOR),
      fact(t('about.license'), t('about.licenseValue')),
      element('p', 'about', t('about.filters')),
    ),
  );
}

function privacyButton(): HTMLButtonElement {
  const open = button(t('privacy.read'), () => showScreen('privacy'), '', 'shield');
  // Found again by this when the screen is left, also if the settings were drawn anew meanwhile.
  open.id = 'open-privacy';
  return open;
}

/** The policy, part by part: each can be focused, so that the arrow keys scroll through it. */
function drawPrivacy(): void {
  const date = PRIVACY_UPDATED.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const parts = privacyParts(resolveLanguage(settings.language), { account: !!account }).map((part) => {
    const node = section(part.title, ...part.text.map((line) => element('p', '', line)));
    node.tabIndex = 0;
    return node;
  });
  $('#privacy-body').replaceChildren(element('p', 'about', t('privacy.updated', { date })), ...parts);
}

/** After the viewer picks another language: everything on screen is written again, and the pick keeps focus. */
function changeLanguage(): void {
  setLanguage(resolveLanguage(settings.language));
  applyStaticText();
  tick();
  reveal();
  const here = trail[trail.length - 1]!;
  if (here === 'settings') {
    drawSettings();
    document.querySelector<HTMLElement>(`[data-choice="language:${settings.language}"]`)?.focus();
  }
  if (here === 'privacy') drawPrivacy();
}

// The screens: the start screen, settings, history and the box for clearing it. Back goes one step
// back along the way here, and gives focus back to the button that was pressed to come.

type Screen = 'home' | 'settings' | 'history' | 'clear' | 'account' | 'privacy';
const SCREENS: Record<Screen, HTMLElement> = {
  home: $('#home'),
  settings: $('#settings'),
  history: $('#history'),
  clear: $('#clear-history'),
  account: $('#account'),
  privacy: $('#privacy'),
};
const TITLES: Record<Screen, MessageKey> = {
  home: 'home.title',
  settings: 'home.settings',
  history: 'history.title',
  clear: 'history.clear',
  account: 'account.title',
  privacy: 'privacy.title',
};
const trail: Screen[] = ['home'];
const openers: HTMLElement[] = [];

function reveal(): void {
  const here = trail[trail.length - 1]!;
  for (const [name, node] of Object.entries(SCREENS)) node.hidden = name !== here;
  const before = trail[trail.length - 2];
  const label = SCREENS[here].querySelector('.back .label');
  if (label && before) label.textContent = t(TITLES[before]);
}

function showScreen(screen: Screen): void {
  openers.push(document.activeElement as HTMLElement);
  trail.push(screen);
  if (screen === 'settings') drawSettings();
  if (screen === 'history') drawHistory();
  if (screen === 'clear') drawClear();
  if (screen === 'account') view?.draw();
  if (screen === 'privacy') drawPrivacy();
  reveal();
  focusFirst(screen);
}

/** What a screen puts the focus on when it comes up: its first page or choice, and the way back as a last resort. */
function focusFirst(screen: Screen): void {
  const wanted = {
    home: ['#address'],
    settings: ['#options button'],
    history: ['.entry', '#open-clear', '.back'],
    clear: ['#clear-options button', '.back'],
    account: ['#account-email', '#account-sync', '.back'],
    privacy: ['#privacy-body section', '.back'],
  }[screen];
  for (const selector of wanted) {
    const node = SCREENS[screen].querySelector<HTMLElement>(selector) ?? (screen === 'home' ? document.querySelector<HTMLElement>(selector) : null);
    if (node) return node.focus();
  }
}

function leaveScreen(): void {
  if (trail.length < 2) return;
  const left = trail.pop();
  const here = trail[trail.length - 1]!;
  // What was cleared or removed shows when the history is looked at again.
  if (here === 'history') drawHistory();
  // Who is signed in may have changed.
  if (here === 'settings' && left === 'account') drawSettings();
  reveal();
  if (left === 'settings' || left === 'account') render();
  const opener = openers.pop();
  // A button drawn again is found by its id.
  const again = opener?.isConnected ? opener : opener?.id ? document.getElementById(opener.id) : null;
  const target = again && !again.closest('[hidden]') ? again : null;
  if (target) target.focus();
  else focusFirst(here);
}

// History.

const PAGE = 50;
let shown = PAGE;
const clock = (at: number) => new Date(at).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

function visitRow(visit: Visit): HTMLElement {
  const host = siteName(visit.url);
  const name = visit.title || host;
  const row = element('div', 'visit');
  const entry = element('button', 'entry');
  entry.type = 'button';
  entry.dataset.initial = [...name][0]!.toUpperCase();
  entry.style.setProperty('--hue', hueOf(host));
  const text = element('span', 'text');
  text.append(element('span', 'title', name), element('span', 'where', visit.from === 'phone' ? `${host} · ${t('history.fromPhone')}` : host));
  entry.append(text, element('time', '', clock(visit.at)));
  addIcon(entry, visit.url, visit.icon);
  entry.addEventListener('click', () => open(visit.url));
  const remove = button(
    '',
    () => {
      const index = [...document.querySelectorAll('#history-list .entry')].indexOf(entry);
      history.remove(visit.url);
      changed();
      drawHistory();
      render();
      const left = document.querySelectorAll<HTMLElement>('#history-list .entry');
      (left[Math.min(index, left.length - 1)] ?? SCREENS.history.querySelector<HTMLElement>('.back')!).focus();
    },
    'remove round',
    'trash',
  );
  remove.setAttribute('aria-label', t('history.removeFrom', { name }));
  row.append(entry, remove);
  return row;
}

function drawHistory(): void {
  const visits = history.all();
  $('#open-clear').hidden = visits.length === 0;
  if (!visits.length) {
    const why = settings.recordHistory ? t('history.empty') : t('history.emptyOff');
    $('#history-list').replaceChildren(element('p', 'empty', why));
    return;
  }
  const nodes: HTMLElement[] = [];
  for (const group of groupByDay(visits.slice(0, shown), Date.now())) nodes.push(element('h3', 'day', group.label), ...group.visits.map(visitRow));
  if (visits.length > shown) {
    nodes.push(
      button(
        t('history.more', { count: visits.length - shown }),
        () => {
          const before = shown;
          shown += PAGE;
          drawHistory();
          document.querySelectorAll<HTMLElement>('#history-list .entry')[before]?.focus();
        },
        'more',
      ),
    );
  }
  $('#history-list').replaceChildren(...nodes);
}

// Clearing the history. The button asks twice, so that a stray OK does not wipe it.

let clearRange: Range = 'hour';
let armed = 0;

function drawClear(): void {
  const summary = element('p', 'about');
  const group = element('div', 'choices');
  const wipe = button(
    t('history.clear'),
    () => {
      if (!armed) {
        armed = window.setTimeout(disarm, 6000);
        wipe.lastChild!.textContent = t('clear.again');
        return;
      }
      const gone = history.clear(rangeStart(clearRange, Date.now())).length;
      changed();
      disarm();
      render();
      update(gone ? t('clear.deleted', { count: gone }) : '');
      group.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    },
    'danger',
    'trash',
  );
  function disarm(): void {
    clearTimeout(armed);
    armed = 0;
    wipe.lastChild!.textContent = t('history.clear');
  }
  function update(message = ''): void {
    const count = history.since(rangeStart(clearRange, Date.now())).length;
    summary.textContent = message || (count ? t('clear.willDelete', { count }) : t('clear.nothing'));
    wipe.disabled = count === 0;
  }
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', t('clear.range'));
  for (const value of Object.keys(RANGES) as Range[]) {
    const option = button(t(RANGES[value]), () => {
      clearRange = value;
      for (const other of group.children) other.setAttribute('aria-pressed', String(other === option));
      disarm();
      update();
    });
    option.setAttribute('aria-pressed', String(value === clearRange));
    group.append(option);
  }
  update();
  const actions = element('div', 'clear-actions');
  actions.append(wipe);
  $('#clear-options').replaceChildren(
    section(t('clear.what'), row(t('clear.range'), t('clear.rangeNote'), group), summary),
    ...(account?.state().email ? [element('p', 'about', t('clear.account'))] : []),
    actions,
    element('p', 'about', t('clear.cookies')),
  );
}

// The account (shared/account/account.ts): the start screen, the look and the history of the phone, here too.
const account = openAccount(device, showNewData);
const view = account && accountView($('#account-body'), account);
const openAccountButton = $<HTMLButtonElement>('#open-account');
let pending = 0;

/** Sends a change on its way shortly; several in a row go together. */
function changed(): void {
  if (!account) return;
  clearTimeout(pending);
  pending = window.setTimeout(() => void account.sync(), 1500);
}

function accountSection(): HTMLElement {
  const email = account!.state().email;
  const open = button(email ? t('account.title') : t('account.signIn'), () => showScreen('account'), email ? '' : 'primary', 'person');
  open.id = 'settings-account';
  return section(t('account.title'), row(email ?? t('account.signedOut'), email ? statusLine(account!.state()) : t('account.settingsNote'), open));
}

/** The button at the top: the first letter of who is signed in, or the outline of a person. */
function drawAccountButton(): void {
  const email = account?.state().email;
  openAccountButton.hidden = !account;
  openAccountButton.classList.toggle('signed-in', !!email);
  openAccountButton.replaceChildren(email ? [...email][0]!.toUpperCase() : icon('person'));
}

/** Draws what a sync brought, leaving the remote where it was. */
function showNewData(): void {
  const language = settings.language;
  settings = device.settings();
  applyTheme();
  publishLook();
  const focused = document.activeElement as HTMLElement | null;
  const scope = focused?.closest('main');
  const index = scope ? focusableElements(scope).indexOf(focused!) : -1;
  if (settings.language !== language) changeLanguage();
  render();
  const here = trail[trail.length - 1]!;
  if (here === 'history') drawHistory();
  // Not under the fingers of someone typing.
  if (here === 'settings' && !(focused instanceof HTMLInputElement)) drawSettings();
  if (focused && !focused.isConnected && scope) {
    const now = focusableElements(scope);
    (now[Math.min(index, now.length - 1)] ?? address).focus({ preventScroll: true });
  }
}

if (account) {
  account.subscribe(() => {
    drawAccountButton();
    const here = trail[trail.length - 1]!;
    if (here === 'account') view!.update();
    // The line under the address in the settings follows the sync.
    const line = document.querySelector('#settings-account')?.parentElement?.querySelector('small');
    if (line && account.state().email) line.textContent = statusLine(account.state());
  });
  openAccountButton.addEventListener('click', () => {
    if (trail[trail.length - 1] !== 'account') showScreen('account');
  });
  // While the screen is up, what was done on the phone arrives within a minute.
  setInterval(() => {
    if (document.visibilityState === 'visible') void account.sync();
  }, 60_000);
}

// What sites reported since this screen was last up (shared/handoff.ts). The key pair is made on first
// use; its public half goes into the launch parameters for the pages to seal their reports with.
const system = (window as any).webOSSystem ?? (window as any).PalmSystem;
const mailbox: Promise<Mailbox | null> =
  system && globalThis.crypto?.subtle ? openMailbox(localStorage).catch(() => null) : Promise.resolve(null);

/** Leaves the theme and colour where the menu on sites finds them. */
function publishLook(): void {
  if (!system) return;
  try {
    const { theme, accent, language, recordHistory } = settings;
    writeBox(system, { ...readBox(system), look: { theme, accent, language, recordHistory } });
  } catch {
    // The launch parameters could not be written: sites keep the look they had.
  }
}

/** Takes in what sites reported; says whether a page that was left asked for the History screen. */
async function collectVisits(): Promise<boolean> {
  publishLook();
  const box = await mailbox;
  if (!box) return false;
  try {
    const sent = readBox(system);
    const reports = (await Promise.all(sent.log.map((entry) => box.open(entry)))).filter((report): report is Report => report !== null);
    // What the viewer asked for from a page is no visit, and is not recorded as one.
    const visits: Visit[] = reports.filter((report) => !report.action);
    const added = reports.filter((report) => report.action === 'add');
    if (settings.recordHistory && visits.length) history.add(visits);
    for (const page of added) sites.add(withoutChallengeParams(page.url));
    // The icons of the sites on the start screen are no record of what was visited, so they are kept either way.
    sites.learnIcons([...visits, ...added]);
    writeBox(system, { ...sent, key: box.publicKey, log: [] });
    if ((settings.recordHistory && visits.length) || added.length) changed();
    return reports.some((report) => report.action === 'history');
  } catch {
    // The launch parameters could not be read or written: the history just stays as it was.
    return false;
  }
}

/** Draws the start screen again after sites reported, and goes to History when the page that was left asked for it. */
function comeBack(wantsHistory: boolean): void {
  render();
  if (wantsHistory && trail[trail.length - 1] === 'home') showScreen('history');
}

function tick(): void {
  const now = new Date();
  const hour = now.getHours();
  $('#clock').textContent = now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  $('#date').textContent = now.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  $('#greeting').textContent =
    t(hour < 6 ? 'greeting.night' : hour < 12 ? 'greeting.morning' : hour < 18 ? 'greeting.day' : 'greeting.evening');
}

$('#address-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const url = resolveInput(address.value, ENGINES[settings.search].url);
  if (url) open(url);
});

$('#add-favourite').addEventListener('click', () => {
  const url = resolveInput(address.value, ENGINES[settings.search].url);
  if (!url) return addSite();
  sites.add(withoutChallengeParams(url));
  changed();
  address.value = '';
  render();
});

edit.addEventListener('click', () => {
  editing = !editing;
  render();
});
$('#show-history').addEventListener('click', () => showScreen('history'));
$('#open-history').addEventListener('click', () => showScreen('history'));
$('#open-clear').addEventListener('click', () => showScreen('clear'));
openSettings.addEventListener('click', () => showScreen('settings'));
for (const back of document.querySelectorAll('.back')) back.addEventListener('click', leaveScreen);
// The box's form is only for layout; Enter in a field presses the main button.
$('#dialog form').addEventListener('submit', (event) => event.preventDefault());
for (const input of [nameField, urlField]) {
  input.addEventListener('keydown', (event) => {
    if (event.keyCode !== Key.ok) return;
    event.preventDefault();
    $<HTMLButtonElement>('#dialog .primary').click();
  });
}

enableKeyboard();
enableWheelScroll();
watchTyping();
// OK on a text box brings up the TV's keyboard; this goes before the keys of the dialog below.
window.addEventListener('keydown', (event) => void okOpensKeyboard(event, document.activeElement), true);

window.addEventListener('keydown', (event) => {
  const direction = DIRECTION_OF[event.keyCode];
  const focused = document.activeElement as HTMLElement | null;
  if (direction && !staysInField(focused, direction)) {
    event.preventDefault();
    const box = !blocked.hidden ? blocked : !dialog.hidden ? dialog : null;
    const choices = focusableElements(box ?? document);
    if (moveFocus(direction, choices, focused) || !box) return;
    // The buttons of a box are in one row. Down goes through them as well: nothing else is below.
    if (direction === 'down') choices[choices.indexOf(focused!) + 1]?.focus();
  } else if (event.keyCode === Key.back) {
    if (!blocked.hidden) return closeBlocked();
    if (!dialog.hidden) return closeDialog();
    if (trail.length > 1) return leaveScreen();
    if (editing) {
      editing = false;
      render();
      return edit.focus();
    }
    // LG requires Back on the first screen to leave for the TV's home screen.
    const system = (window as any).webOSSystem ?? (window as any).PalmSystem;
    if (system?.platformBack) system.platformBack();
    else window.close();
  }
});

applyTheme();
tick();
setInterval(tick, 10_000);
render();
drawAccountButton();
void account?.start();
void collectVisits().then(comeBack);
const launched = launchedWith();
// A link sent with the launch, or else the chosen page, opens once, when the app
// starts; coming back shows this screen.
const started = sessionStorage.getItem('tvb:started');
sessionStorage.setItem('tvb:started', '1');
let sent = started ? null : launched;
// webOS announces the launch parameters just before the page has loaded.
document.addEventListener('webOSLaunch', (event) => {
  if (!started) sent = linkIn((event as CustomEvent).detail) ?? sent;
});
if (!started) {
  // Leaving before the page has loaded would replace this screen in the history,
  // and "home" could not come back to it.
  window.addEventListener(
    'load',
    () =>
      setTimeout(() => {
        const url = sent || settings.startPage;
        // The key must be in the launch parameters before a site starts reporting.
        if (url) void collectVisits().finally(() => open(url));
      }, 100),
    { once: true },
  );
}
// A link sent while this screen is up.
document.addEventListener('webOSRelaunch', (event) => {
  const url = linkIn((event as CustomEvent).detail);
  if (url) open(url);
});
// Coming back with history.back() can restore this page without reloading it.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  void collectVisits().then(comeBack);
  void account?.sync();
});
