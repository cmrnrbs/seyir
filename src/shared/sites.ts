// The sites on the start screen, in the order the viewer arranged them.
import { cleanIcon } from './icon';
import { canParse } from './parse';
import { createList } from './store';

type KeyValue = Pick<Storage, 'getItem' | 'setItem'>;

export interface Site {
  url: string;
  name: string;
  /** The icon the site names for itself, once a visit has shown it. */
  icon?: string;
}

export function siteName(url: string): string {
  const { host, pathname } = new URL(url);
  return host.replace(/^www\./, '') + (pathname === '/' ? '' : pathname);
}

const usable = (url: unknown): url is string => typeof url === 'string' && /^https?:\/\//.test(url) && canParse(url);

/** What may be stored or taken from elsewhere: web addresses, each with a name. Anything else is dropped. */
export function cleanSites(value: unknown): Site[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is Partial<Site> & { url: string } => usable((item as Site | null)?.url))
    .map(({ url, name, icon }) => ({ url, name: typeof name === 'string' && name.trim() ? name : siteName(url), ...(cleanIcon(icon) ? { icon: icon! } : {}) }));
}

export function createSites(storage: KeyValue, key: string, limit: number, oldKey: string) {
  const all = (): Site[] => {
    try {
      const saved = storage.getItem(key);
      // Before names, only addresses were kept.
      const value: unknown = saved ? JSON.parse(saved) : createList(storage, oldKey, limit).all().map((url) => ({ url }));
      return cleanSites(value);
    } catch {
      return [];
    }
  };
  const save = (sites: Site[]) => storage.setItem(key, JSON.stringify(sites.slice(0, limit)));
  const named = (url: string, name: string, icon?: string) => ({ url, name: name.trim() || siteName(url), ...(icon ? { icon } : {}) });
  const sameSite = (a: string, b: string) => siteName(new URL(a).origin) === siteName(new URL(b).origin);

  return {
    all,
    full: () => all().length >= limit,
    /** A new site goes to the end; one that is there already gets the new name. */
    add(url: string, name = ''): void {
      const sites = all();
      const index = sites.findIndex((site) => site.url === url);
      if (index < 0) sites.push(named(url, name));
      else sites[index] = named(url, name, sites[index]!.icon);
      save(sites);
    },
    update(oldUrl: string, url: string, name: string): void {
      const sites = all().filter((site) => site.url === oldUrl || site.url !== url);
      // A site that stays the same site keeps its icon.
      save(sites.map((site) => (site.url === oldUrl ? named(url, name, sameSite(oldUrl, url) ? site.icon : undefined) : site)));
    },
    /** Takes the icons that visits showed for the sites we have: the newest visit of a site decides. */
    learnIcons(visits: { url: string; at: number; icon?: string }[]): void {
      const newest = new Map<string, { at: number; icon: string }>();
      for (const visit of visits) {
        if (!visit.icon || !usable(visit.url)) continue;
        const host = siteName(new URL(visit.url).origin);
        if (visit.at >= (newest.get(host)?.at ?? 0)) newest.set(host, { at: visit.at, icon: visit.icon });
      }
      const sites = all();
      let changed = false;
      for (const site of sites) {
        const learnt = newest.get(siteName(new URL(site.url).origin));
        if (learnt && learnt.icon !== site.icon) {
          site.icon = learnt.icon;
          changed = true;
        }
      }
      if (changed) save(sites);
    },
    remove: (url: string) => save(all().filter((site) => site.url !== url)),
    move(url: string, step: -1 | 1): void {
      const sites = all();
      const from = sites.findIndex((site) => site.url === url);
      const to = from + step;
      if (from < 0 || to < 0 || to >= sites.length) return;
      [sites[from], sites[to]] = [sites[to]!, sites[from]!];
      save(sites);
    },
  };
}
