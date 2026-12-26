// Tabs as a site's page sees them: the menu's button, Back in a tab without history, and the windows the page opens.
// Which other pages are open stays out of here: a site can read what is drawn on its page.
import { t } from '../src/shared/i18n';
import { isSameSite } from '../src/shared/site';
import { word } from './words';

const ask = message => chrome.runtime.sendMessage(message).catch(() => undefined);
/** The remote's Back, which the TV's Chromium gives a page as Escape. */
const BACK = 27;
/** An ad that comes with the press on a player comes this soon after the film has started. */
const SAME_PRESS_MS = 3000;
let others = 0;
/** The page of this tab that the start screen opened: Back from it is the start screen, and the page stays open. */
let first;
let badge = null;
const here = () => window.navigation?.currentEntry?.key;
const back = () => void ask({ action: 'back', key: here() });

async function recount() {
  ({ others, first } = (await ask({ action: 'count', key: here(), length: history.length })) ?? { others: 0 });
  if (badge) badge.textContent = others ? String(others + 1) : '';
}

/** The menu's button. `tool` makes one in the menu's own style. */
export function tabsButton(tool, close) {
  const button = tool(word('tabs'), 'tabs', () => {
    close();
    void ask('tabs');
  });
  button.dataset.action = 'tabs';
  badge = document.createElement('span');
  badge.className = 'badge';
  button.append(badge);
  return button;
}

/** The menu's own Back. */
export const backButton = close => () => {
  close();
  back();
};

export function watchTabs({ ui, matcher, blocking }) {
  void recount();
  void ask({ action: 'blocking', on: blocking });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void recount();
  });
  // A page that uses the key itself keeps it. The browser's own Back does for the pages of a single tab.
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented || event.keyCode !== BACK || !(others || (first && first === here()))) return;
    event.preventDefault();
    back();
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id === chrome.runtime.id && message?.where) reply(here());
  });
  let started = -Infinity;
  window.addEventListener('play', () => (started = performance.now()), true);
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || typeof message?.popup !== 'string') return;
    const { popup } = message;
    if (!blocking || isSameSite(popup, location.href)) return reply('open');
    const named = /^https?:/.test(popup);
    const offer = named && !matcher.isAd(popup, location.href);
    // The press that opened it has started a film as well: the offer to open our player stays up.
    const withFilm = ui.takeOkAction() && performance.now() - started < SAME_PRESS_MS;
    if (!withFilm) ui.toast(named ? `${t('guard.popup')}: ${new URL(popup).host}` : t('guard.popup'),
      offer ? { label: t('guard.openAnyway'), run: () => void ask({ action: 'open', url: popup }) } : undefined);
    reply('close');
  });
}
