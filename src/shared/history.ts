// The pages the viewer visited, kept by the start screen: newest first, each address once.
import { locale, t } from './i18n';
import { cleanIcon } from './icon';
import { canParse } from './parse';
import type { KeyValue } from './store';

export interface Visit {
  url: string;
  title: string;
  /** When the page was last visited, in milliseconds. */
  at: number;
  /** The icon the site names for itself, when it was known. */
  icon?: string;
  /** Which kind of device it was visited on, when the history is shared through an account. */
  from?: Device;
}

export type Device = 'tv' | 'phone';

/** What may be stored: a web address, a short title and a time. Anything else is dropped. */
export function cleanVisit(value: unknown): Visit | null {
  if (!value || typeof value !== 'object') return null;
  const { url, title, at, icon, from } = value as Record<string, unknown>;
  if (typeof url !== 'string' || url.length > 2000 || !/^https?:\/\//.test(url) || !canParse(url)) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return null;
  const visit: Visit = { url, title: typeof title === 'string' ? title.replace(/\s+/g, ' ').trim().slice(0, 200) : '', at };
  const known = cleanIcon(icon);
  if (known) visit.icon = known;
  if (from === 'tv' || from === 'phone') visit.from = from;
  return visit;
}

export function createHistory(storage: KeyValue, key: string, limit: number) {
  const all = (): Visit[] => {
    try {
      const value: unknown = JSON.parse(storage.getItem(key) ?? '[]');
      return Array.isArray(value) ? value.flatMap((item) => cleanVisit(item) ?? []) : [];
    } catch {
      return [];
    }
  };
  const save = (items: Visit[]) => storage.setItem(key, JSON.stringify(items.slice(0, limit)));
  const newestFirst = (a: Visit, b: Visit) => b.at - a.at;
  return {
    all,
    /** Merges visits in; an address seen again moves up, and a title is kept until a better one comes. */
    add(visits: Visit[]): void {
      const byUrl = new Map<string, Visit>();
      for (const visit of [...all(), ...visits.flatMap((item) => cleanVisit(item) ?? [])].sort((a, b) => a.at - b.at)) {
        const icon = visit.icon ?? byUrl.get(visit.url)?.icon;
        byUrl.set(visit.url, { ...visit, title: visit.title || byUrl.get(visit.url)?.title || '', ...(icon ? { icon } : {}) });
      }
      save([...byUrl.values()].sort(newestFirst));
    },
    remove(url: string): void {
      save(all().filter((visit) => visit.url !== url));
    },
    /** The visits since a time, or all of them. */
    since(from?: number): Visit[] {
      return all().filter((visit) => from === undefined || visit.at >= from);
    },
    /** Removes the visits since a time, or all of them; returns what was removed. */
    clear(from?: number): Visit[] {
      const gone = this.since(from);
      save(all().filter((visit) => from !== undefined && visit.at < from));
      return gone;
    },
  };
}

/** The ranges of time the history can be cleared by, with the key of the text that names each. */
export const RANGES = {
  hour: 'range.hour',
  day: 'range.day',
  week: 'range.week',
  all: 'range.all',
} as const;

export type Range = keyof typeof RANGES;

/** Where a range starts; undefined for all of it. */
export function rangeStart(range: Range, now: number): number | undefined {
  if (range === 'hour') return now - 3_600_000;
  if (range === 'week') return now - 7 * 86_400_000;
  if (range === 'day') return new Date(new Date(now).setHours(0, 0, 0, 0)).getTime();
  return undefined;
}

const dayOf = (time: number) => new Date(time).toDateString();

/** "Today", "Yesterday" or the date, for the heading of a day in the list. */
export function dayLabel(at: number, now: number): string {
  if (dayOf(at) === dayOf(now)) return t('history.today');
  if (dayOf(at) === dayOf(now - 86_400_000)) return t('history.yesterday');
  return new Date(at).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

/** The list split by day, in the order it came. */
export function groupByDay(visits: Visit[], now: number): { label: string; visits: Visit[] }[] {
  const groups: { label: string; visits: Visit[] }[] = [];
  for (const visit of visits) {
    const label = dayLabel(visit.at, now);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.visits.push(visit);
    else groups.push({ label, visits: [visit] });
  }
  return groups;
}
