// Requests to ad servers, stopped before they leave the TV. The browser does it by rules it is given once and keeps in
// its profile (declarativeNetRequest): the extension sees none of the requests. The scripts on the page (adblock.ts)
// come too late for that, a page's ad scripts have run by then; they hide the boxes that stay empty.
//
// The rules are the bundled list (ads.json, made by build.mjs) and one for each site where the viewer has switched
// blocking off. A page keeps that switch in its own storage and says on every load how it stands.
const rules = chrome.declarativeNetRequest;
const session = chrome.storage.session;
const isSite = ({ action }) => action.type === 'allowAllRequests';

/** The sites with blocking off, as { origin: rule }. Read from the rules once in a run; that is slow with a long list. */
async function sites() {
  const { off } = await session.get('off');
  if (off) return off;
  const kept = await rules.getDynamicRules();
  // The list's first rule carries the number of its contents.
  if (!kept.some(({ id }) => id === __ADS__)) {
    const list = await (await fetch(chrome.runtime.getURL('ads.json'))).json();
    await rules.updateDynamicRules({ removeRuleIds: kept.filter(rule => !isSite(rule)).map(({ id }) => id), addRules: list });
  }
  const found = Object.fromEntries(kept.filter(isSite).map(({ id, condition }) => [condition.urlFilter.slice(1, -1), id]));
  await session.set({ off: found });
  return found;
}

// One change at a time: each begins with what the one before has left.
let settled = sites().catch(error => console.error('Ad requests are not blocked: ' + error));

/** How the switch of the page's site stands. Answers when the next load of the page goes by it. */
export function blocking(tab, { on }) {
  const { origin } = new URL(tab.url);
  settled = settled.then(async () => {
    const off = await sites();
    if (on === !Object.hasOwn(off, origin)) return;
    if (on) {
      await rules.updateDynamicRules({ removeRuleIds: [off[origin]] });
      delete off[origin];
    } else {
      const id = Math.max(0, ...Object.values(off)) + 1;
      const condition = { urlFilter: `|${origin}/`, resourceTypes: ['main_frame'] };
      await rules.updateDynamicRules({ addRules: [{ id, priority: 3, action: { type: 'allowAllRequests' }, condition }] });
      off[origin] = id;
    }
    await session.set({ off });
  }).catch(error => console.error('The site keeps its blocking: ' + error));
  return settled;
}
