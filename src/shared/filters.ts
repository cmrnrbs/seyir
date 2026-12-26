import { isSameSite } from './site';

export interface Rules {
  /** Ad servers; a host also covers its subdomains. */
  hosts: string[];
  /** Hosts that are ads when a window opens there. */
  windowHosts?: string[];
  /** CSS selectors hidden on every page. */
  selectors: string[];
  /** CSS selectors hidden on one site and its subdomains. */
  siteSelectors: Record<string, string[]>;
  /** Selectors that must stay visible on one site. */
  siteExceptions?: Record<string, string[]>;
  /** Sites where the general hiding rules break the page. */
  noGeneric?: string[];
}

/** "a.b.example.com" → itself, "b.example.com", "example.com", "com". */
const suffixes = (hostname: string) => hostname.split('.').map((_, index, labels) => labels.slice(index).join('.'));

const listed = (map: Record<string, string[]> | undefined, name: string) =>
  map && Object.hasOwn(map, name) ? map[name]! : [];

export function createMatcher(...lists: Rules[]) {
  const hosts = new Set(lists.flatMap((list) => [...list.hosts, ...(list.windowHosts ?? [])]));
  return {
    /** `page` is the address of the page asking; it resolves relative addresses. */
    isAd(url: string, page?: string): boolean {
      try {
        const { protocol, hostname, href } = new URL(url, page);
        // A site's own requests are left alone: blocking them breaks what the viewer came for.
        if (page && isSameSite(href, page)) return false;
        return protocol.startsWith('http') && suffixes(hostname).some((name) => hosts.has(name));
      } catch {
        return false;
      }
    },
    selectorsFor(hostname: string): string[] {
      const names = suffixes(hostname);
      const noGeneric = lists.some((list) => list.noGeneric?.some((site) => names.includes(site)));
      const allowed = new Set(lists.flatMap((list) => names.flatMap((name) => listed(list.siteExceptions, name))));
      return lists
        .flatMap((list) => [
          ...(noGeneric ? [] : list.selectors),
          ...names.flatMap((name) => listed(list.siteSelectors, name)),
        ])
        .filter((selector) => !allowed.has(selector));
    },
  };
}

export type Matcher = ReturnType<typeof createMatcher>;
