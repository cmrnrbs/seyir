// What a signed-in viewer's devices share (the look, the sites of the home screen and the history), and how
// two copies of it become one. Pure: no storage, no network.
//
// The settings and the sites are each taken whole from whichever copy changed them last. The history is
// added together, and what was removed or cleared is remembered so that another copy does not bring it back.
import { cleanVisit, type Visit } from '../history';
import { parseSettings, type Settings } from '../settings';
import { cleanSites, type Site } from '../sites';

export const HISTORY_LIMIT = 300;
export const SITE_LIMIT = 24;
const REMOVED_LIMIT = 300;
const CLEARED_LIMIT = 20;
/** Keeps what is uploaded well under the size a stored document may have. */
const SIZE_LIMIT = 600_000;

export type SharedSettings = Pick<Settings, 'theme' | 'accent' | 'language' | 'search' | 'showRecent'>;

export interface Data {
  settings: SharedSettings;
  /** When the settings, or the sites, were last changed by the viewer; 0 before any change. */
  settingsAt: number;
  sites: Site[];
  sitesAt: number;
  history: Visit[];
  /** Pages removed one by one: address to the time of removing. */
  removed: Record<string, number>;
  /** Spans of time whose visits were cleared. */
  cleared: [from: number, to: number][];
}

export const sharedSettings = ({ theme, accent, language, search, showRecent }: Settings): SharedSettings => ({ theme, accent, language, search, showRecent });

const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0);

/** A change made now, after everything seen so far, also when this device's clock is behind. */
export const stamp = (now: number, before: number) => Math.max(now, before + 1);

/** The spans with the overlapping ones joined, newest first. */
function joinSpans(spans: [number, number][]): [number, number][] {
  const sorted = spans.filter(([from, to]) => Number.isFinite(from) && Number.isFinite(to) && from <= to).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const joined: [number, number][] = [];
  for (const [from, to] of sorted) {
    const last = joined[joined.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined.reverse().slice(0, CLEARED_LIMIT);
}

const newestRemoved = (entries: [string, number][]) => Object.fromEntries(entries.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, REMOVED_LIMIT));

/** The visits of several lists as one: newest first, each address once, none that was removed or cleared. */
function joinVisits(visits: Visit[], removed: Record<string, number>, cleared: [number, number][]): Visit[] {
  const byUrl = new Map<string, Visit>();
  for (const visit of [...visits].sort((a, b) => a.at - b.at)) {
    if ((Object.hasOwn(removed, visit.url) && visit.at <= removed[visit.url]!) || cleared.some(([from, to]) => visit.at >= from && visit.at <= to)) continue;
    const before = byUrl.get(visit.url);
    const icon = visit.icon ?? before?.icon;
    const from = visit.from ?? before?.from;
    byUrl.set(visit.url, { url: visit.url, title: visit.title || before?.title || '', at: visit.at, ...(icon ? { icon } : {}), ...(from ? { from } : {}) });
  }
  return [...byUrl.values()].sort((a, b) => b.at - a.at || a.url.localeCompare(b.url)).slice(0, HISTORY_LIMIT);
}

/** Data as we know it, from anything at all: what was stored, or what came from the account. */
export function parseData(value: unknown): Data {
  const given = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const removed = newestRemoved(
    Object.entries(given.removed && typeof given.removed === 'object' && !Array.isArray(given.removed) ? (given.removed as Record<string, unknown>) : {}).flatMap(([url, at]) =>
      time(at) ? [[url, at as number] as [string, number]] : [],
    ),
  );
  const cleared = joinSpans(
    (Array.isArray(given.cleared) ? given.cleared : []).filter((span): span is [number, number] => Array.isArray(span) && span.length === 2 && typeof span[0] === 'number' && typeof span[1] === 'number'),
  );
  const visits = (Array.isArray(given.history) ? given.history : []).flatMap((item) => cleanVisit(item) ?? []);
  return {
    settings: sharedSettings(parseSettings(given.settings)),
    settingsAt: time(given.settingsAt),
    sites: cleanSites(given.sites).slice(0, SITE_LIMIT),
    sitesAt: time(given.sitesAt),
    history: joinVisits(visits, removed, cleared),
    removed,
    cleared,
  };
}

/** An icon is something a device came across, not a choice: a list of sites keeps it, whichever copy had it. */
function withIcons(sites: Site[], others: Site[]): Site[] {
  const icons = new Map(others.flatMap((site) => (site.icon ? [[site.url, site.icon] as const] : [])));
  return sites.map((site) => (site.icon || !icons.has(site.url) ? site : { ...site, icon: icons.get(site.url)! }));
}

/** The oldest visits go until the whole fits in what can be stored. */
function fit(data: Data): Data {
  let history = data.history;
  while (history.length && JSON.stringify({ ...data, history }).length > SIZE_LIMIT) history = history.slice(0, Math.floor(history.length * 0.8));
  return { ...data, history };
}

/** This device's copy and the account's, for a device that has been in step with the account before. */
export function merge(local: Data, account: Data): Data {
  const both = new Map(Object.entries(local.removed));
  for (const [url, at] of Object.entries(account.removed)) both.set(url, Math.max(at, both.get(url) ?? 0));
  const removed = newestRemoved([...both]);
  const cleared = joinSpans([...local.cleared, ...account.cleared].map(([from, to]) => [from, to]));
  // On a tie the account's copy wins, so that two devices cannot keep overwriting each other.
  const settings = local.settingsAt > account.settingsAt ? local : account;
  const [sites, others] = local.sitesAt > account.sitesAt ? [local, account] : [account, local];
  return fit({
    settings: settings.settings,
    settingsAt: settings.settingsAt,
    sites: withIcons(sites.sites, others.sites),
    sitesAt: sites.sitesAt,
    history: joinVisits([...local.history, ...account.history], removed, cleared),
    removed,
    cleared,
  });
}

/**
 * For a device's first time with an account that has data: the account's look is taken, the sites of both
 * are kept (the account's first), and the histories are added together.
 */
export function join(local: Data, account: Data, now: number): Data {
  const merged = merge({ ...local, settingsAt: 0, sitesAt: 0 }, account);
  const known = new Set(account.sites.map((site) => site.url));
  const added = local.sites.filter((site) => !known.has(site.url));
  return {
    ...merged,
    settings: account.settings,
    settingsAt: account.settingsAt,
    sites: [...withIcons(account.sites, local.sites), ...added].slice(0, SITE_LIMIT),
    sitesAt: added.length ? stamp(now, account.sitesAt) : account.sitesAt,
  };
}

/** What a new account starts with: this device's copy, marked as chosen. */
export const found = (local: Data, now: number): Data => fit({ ...local, settingsAt: stamp(now, local.settingsAt), sitesAt: stamp(now, local.sitesAt) });

export const same = (a: Data, b: Data) => JSON.stringify(parseData(a)) === JSON.stringify(parseData(b));
