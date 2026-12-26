// This browser has no webOS launch-parameter bridge. Keep the normal sealed history format.
// Use one storage entry per handoff so two tabs cannot overwrite one another's reports.
import { LOG_LIMIT } from '../src/shared/handoff';

export async function mailbox(home) {
  const store = chrome.storage.local;
  const saved = await store.get(home ? null : ['look', 'key']);
  const entries = Object.keys(saved).filter(key => key.startsWith('visit/')).sort();
  const box = { key: saved.key, look: saved.look, log: entries.slice(-LOG_LIMIT).map(key => saved[key]) };
  // A page that stays open goes by what is chosen on the start screen meanwhile, such as whether visits are kept.
  if (!home) chrome.storage.onChanged.addListener(({ look }) => look && (box.look = look.newValue));
  return {
    get launchParams() { return { tvb: box }; },
    set launchParams(value) {
      const next = JSON.parse(value).tvb;
      if (home) {
        if (next.key) void store.set({ key: next.key, look: next.look });
        if (entries.length && !next.log.length) void store.remove(entries.splice(0));
        Object.assign(box, next);
      } else if (next.log.length) {
        const id = Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-');
        void store.set({ ['visit/' + Date.now() + '/' + id]: next.log.at(-1) });
      }
    },
  };
}
