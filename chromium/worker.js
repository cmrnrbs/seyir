// Tabs. They are Chromium's own; its tab strip is out of sight in full screen, so Seyir's menu and start screen
// take its place. A start screen is where a new tab begins and where the open ones are listed; it is never listed
// itself, and it closes when the viewer goes from it to another tab.
import { blocking } from './requests';

const HOME = chrome.runtime.getURL('index.html');
/** Pages kept in memory at once. An older tab stays in the list and loads again when it is opened. */
const AWAKE = 3;

const addressOf = tab => tab.pendingUrl || tab.url || '';
const isHome = tab => addressOf(tab).split('#')[0] === HOME;
const recent = tabs => tabs.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
const others = async tab => recent((await chrome.tabs.query({ windowId: tab.windowId })).filter(({ id }) => id !== tab.id));
const show = id => chrome.tabs.update(id, { active: true });
/** The viewer goes from this page to another tab: its films stop, in every frame (every-frame.js). */
const pause = tab => void chrome.tabs.sendMessage(tab.id, { pause: true }).catch(() => {});
/** A tab next to another, in its window: the current one may be a small window that a site has just opened. */
const beside = (tab, url) => chrome.tabs.create({ url, windowId: tab.windowId, index: tab.index + 1, openerTabId: tab.id });

/**
 * A site opens in the start screen's own tab, so the start screen is the page before it. Back there would take the
 * site off the open tabs. This remembers which page of a tab that is: `key` names its place in the tab's history (the
 * page's own navigation.currentEntry.key), and `length` is how long that history was.
 */
const session = chrome.storage.session;
const leaving = id => 'leaving/' + id;
const firstPage = id => 'first/' + id;
async function firstKey(id, { key, length }) {
  const { [leaving(id)]: left, [firstPage(id)]: first } = await session.get([leaving(id), firstPage(id)]);
  // A page that sends the viewer on without a new step in the history has only changed places with the next one.
  if (!key || !(left || (first && first.key !== key && first.length === length))) return first?.key;
  await session.set({ [firstPage(id)]: { key, length } });
  await session.remove(leaving(id));
  return key;
}
chrome.tabs.onRemoved.addListener(id => void session.remove([leaving(id), firstPage(id)]));

/** The start screen over the page that asked: that page stays open as it is, and Back returns to it. */
async function over(tab, part) {
  pause(tab);
  // A new one, which has seen what the pages reported. One that was left behind goes.
  const old = (await others(tab)).filter(isHome);
  await beside(tab, HOME + part);
  await chrome.tabs.remove(old.map(({ id }) => id));
}

const actions = {
  /** Also for the history, which the page has asked the start screen for (src/shared/handoff.ts). */
  home: tab => over(tab, '#over'),
  /** With the focus on the open tabs. */
  tabs: tab => over(tab, '#tabs'),
  async show(tab, { id }) {
    await show(id);
    if (isHome(tab)) await chrome.tabs.remove(tab.id);
  },
  open(tab, { url }) {
    if (!/^https?:/.test(url)) return;
    pause(tab);
    return beside(tab, url);
  },
  /** The start screen is about to open a site in its tab. */
  leaving: tab => session.set({ [leaving(tab.id)]: true }),
  /**
   * Back in a tab: a page back. Before a site that the start screen opened, the start screen, over it. A tab that a
   * page opened closes there, and the one used before it returns.
   */
  async back(tab, { key } = {}) {
    if (key && !isHome(tab) && key === (await session.get(firstPage(tab.id)))[firstPage(tab.id)]?.key) return over(tab, '#back');
    try {
      await chrome.tabs.goBack(tab.id);
    } catch {
      const [previous] = await others(tab);
      if (!previous) return;
      await show(previous.id);
      await chrome.tabs.remove(tab.id);
    }
  },
  blocking,
  /** How many other tabs there are, and the first page of this one. Not which: a site's page has no business knowing. */
  count: async (tab, at) => ({ others: (await others(tab)).length, first: await firstKey(tab.id, at) }),
};

// Only the bundled top-frame scripts can ask, and what they ask is about their own tab. The list of the open tabs,
// with their addresses, is only for the start screen, which asks the browser itself.
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.tab?.id) return;
  const { action, ...values } = typeof message === 'string' ? { action: message } : message;
  // Back in a frame, such as a player that was just pressed, is Back on the page around it.
  if (sender.frameId !== 0 && action === 'back') {
    void chrome.tabs.sendMessage(sender.tab.id, { where: true }, { frameId: 0 }).catch(() => undefined).then(key => actions.back(sender.tab, { key }));
    return;
  }
  if (sender.frameId !== 0) return;
  if (!Object.hasOwn(actions, action) || (action === 'show' && !isHome(sender.tab))) return;
  Promise.resolve(actions[action](sender.tab, values)).then(reply, () => reply());
  return true;
});

// A window a page opens on its own is an ad more often than not. The page that opened it stays in front, and Seyir
// there decides, by the same rule as in the main app; without Seyir there (a verification page) it opens.
chrome.webNavigation.onCreatedNavigationTarget.addListener(async ({ sourceTabId, tabId, url }) => {
  const source = await chrome.tabs.get(sourceTabId).catch(() => null);
  if (!source || isHome(source)) return;
  await show(sourceTabId);
  const answer = await chrome.tabs.sendMessage(sourceTabId, { popup: url }, { frameId: 0 }).catch(() => 'open');
  if (answer !== 'open') return chrome.tabs.remove(tabId).catch(() => {});
  const opened = await chrome.tabs.get(tabId).catch(() => null);
  if (!opened) return;
  pause(source);
  if (opened.windowId === source.windowId) return show(tabId);
  // Full screen shows one window: what was meant for a window of its own goes in a tab.
  await beside(source, url);
  await chrome.tabs.remove(tabId);
});

// One tab is heard, the one on screen. An ad that comes and goes changes that twice in a moment: one change is
// finished before the next is looked at, or the film would be left without sound.
let settled = Promise.resolve();
async function settle(windowId) {
  const tabs = recent(await chrome.tabs.query({ windowId }));
  await Promise.allSettled(tabs.filter(tab => Boolean(tab.mutedInfo?.muted) === tab.active).map(tab => chrome.tabs.update(tab.id, { muted: !tab.active })));
  const sleepy = tabs.filter(tab => !isHome(tab)).slice(AWAKE).filter(tab => !tab.active && !tab.discarded);
  await Promise.allSettled(sleepy.map(tab => chrome.tabs.discard(tab.id)));
}
chrome.tabs.onActivated.addListener(({ windowId }) => {
  settled = settled.then(() => settle(windowId)).catch(() => {});
});

// Chromium offers to translate any page that is not in English, the language of its own menus, in a window of its own.
void chrome.privacy.services.translationServiceEnabled.set({ value: false });
