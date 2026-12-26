// The open tabs on the start screen, which stands in for Chromium's tab strip. The browser itself is asked, so the
// list never passes through a site's page.
import { siteButton } from '../src/home/main';
import { button } from '../src/home/dom';
import { createDevice } from '../src/shared/account/device';
import { siteName } from '../src/shared/sites';
import { word } from './words';

const HOME = chrome.runtime.getURL('index.html');
const ask = message => chrome.runtime.sendMessage(message);

export async function showTabs({ arrived, left }) {
  const section = document.createElement('section');
  section.id = 'tabs';
  section.hidden = true;
  const heading = document.createElement('div');
  heading.className = 'heading';
  heading.append(document.createElement('h2'));
  const list = document.createElement('div');
  list.className = 'open-tabs';
  section.append(heading, list);
  document.getElementById('favourites').before(section);
  const own = await chrome.tabs.getCurrent();
  let others = 0;

  async function draw() {
    const tabs = (await chrome.tabs.query({ windowId: own.windowId })).filter(({ id }) => id !== own.id);
    others = tabs.length;
    const pages = tabs.filter(tab => !(tab.url || tab.pendingUrl || '').startsWith(HOME)).sort((a, b) => b.lastAccessed - a.lastAccessed);
    // The icon a visit showed is the sharpest one the site has. The tab's own is made for a tab strip.
    const visits = createDevice(localStorage, 'tv').history.all();
    const iconOf = (tab, url) => visits.find(visit => visit.icon && siteName(visit.url).split('/')[0] === siteName(url).split('/')[0])?.icon ?? tab.favIconUrl;
    const focused = [...list.querySelectorAll('button')].indexOf(document.activeElement);
    section.hidden = !pages.length;
    heading.firstChild.textContent = `${word('open')} (${pages.length})`;
    list.replaceChildren(...pages.map(tab => {
      const url = tab.url || tab.pendingUrl || '';
      const name = tab.title || siteName(url) || url;
      const item = document.createElement('div');
      item.className = 'tab';
      const close = button('', () => void chrome.tabs.remove(tab.id), 'round', 'close');
      close.setAttribute('aria-label', word('close', { name }));
      item.append(siteButton({ url, name, icon: iconOf(tab, url) }, 'chip', name, () => void ask({ action: 'show', id: tab.id })), close);
      return item;
    }));
    // Closing a tab leaves the remote on the close button of the next one, so several can go in a row.
    if (focused < 0) return;
    const buttons = list.querySelectorAll('button');
    (buttons[Math.min(focused, buttons.length - 1)] ?? document.getElementById('address')).focus();
  }
  let waiting = 0;
  const changed = () => {
    clearTimeout(waiting);
    waiting = setTimeout(draw, 80);
  };
  for (const event of ['onCreated', 'onRemoved', 'onUpdated', 'onReplaced']) chrome.tabs[event].addListener(changed);
  new MutationObserver(changed).observe(document.documentElement, { attributeFilter: ['lang'] });

  // What the start screen has no use for goes back a page, or to the tab the viewer came from. The browser does it
  // where this is the only tab, and after Back brought the viewer here from a site: it asks before it closes the app.
  window.addEventListener('keydown', event => {
    if (!event.isTrusted || event.defaultPrevented || event.keyCode !== 27 || !others || left) return;
    event.preventDefault();
    void ask('back');
  });
  await draw();
  if (arrived) list.querySelector('button')?.focus();
}
