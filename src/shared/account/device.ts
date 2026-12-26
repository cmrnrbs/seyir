// A device's own copy of what an account shares, in its storage: the same keys on the TV and on the phone.
// Every change the viewer makes goes through here, so that it is marked for the other devices. Without an
// account this is simply where the settings, the sites and the history are kept.
import { createHistory, type Device as Kind, type Visit } from '../history';
import { parseSettings, type Settings } from '../settings';
import { createSites } from '../sites';
import type { KeyValue } from '../store';
import { type Data, HISTORY_LIMIT, parseData, SITE_LIMIT, sharedSettings, stamp } from './model';

const SETTINGS = 'tvb:settings';
const SITES = 'tvb:sites';
const HISTORY = 'tvb:history';
const META = 'tvb:sync-meta';

type Meta = Pick<Data, 'settingsAt' | 'sitesAt' | 'removed' | 'cleared'>;
const NEW: Meta = { settingsAt: 0, sitesAt: 0, removed: {}, cleared: [] };

export function createDevice(storage: KeyValue, kind: Kind, now: () => number = Date.now) {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(storage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  };
  const write = (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value));
  const meta = (): Meta => ({ ...NEW, ...((read(META) as Partial<Meta> | null) ?? {}) });
  const mark = (change: (before: Meta) => Partial<Meta>) => {
    const before = meta();
    write(META, { ...before, ...change(before) });
  };
  const sitesChanged = () => mark((before) => ({ sitesAt: stamp(now(), before.sitesAt) }));

  const sites = createSites(storage, SITES, SITE_LIMIT, 'tvb:favourites');
  const history = createHistory(storage, HISTORY, HISTORY_LIMIT);
  const settings = (): Settings => parseSettings(read(SETTINGS) ?? {});

  return {
    settings,
    saveSettings(patch: Partial<Settings>): Settings {
      const before = settings();
      const next = parseSettings({ ...before, ...patch });
      write(SETTINGS, next);
      if (JSON.stringify(sharedSettings(next)) !== JSON.stringify(sharedSettings(before))) mark((was) => ({ settingsAt: stamp(now(), was.settingsAt) }));
      return next;
    },

    sites: {
      all: sites.all,
      full: sites.full,
      add(url: string, name?: string): void {
        sites.add(url, name);
        sitesChanged();
      },
      update(oldUrl: string, url: string, name: string): void {
        sites.update(oldUrl, url, name);
        sitesChanged();
      },
      move(url: string, step: -1 | 1): void {
        sites.move(url, step);
        sitesChanged();
      },
      remove(url: string): void {
        sites.remove(url);
        sitesChanged();
      },
      /** Icons are found on the way; learning one is no change of the viewer's. */
      learnIcons: sites.learnIcons,
    },

    history: {
      all: history.all,
      since: history.since,
      add(visits: Visit[]): void {
        history.add(visits.map((visit) => ({ ...visit, from: visit.from ?? kind })));
      },
      remove(url: string): void {
        history.remove(url);
        mark((before) => ({ removed: { ...before.removed, [url]: now() } }));
      },
      clear(from?: number): Visit[] {
        const gone = history.clear(from);
        mark((before) => ({ cleared: [...before.cleared, [from ?? 0, now()]] }));
        return gone;
      },
    },

    /** Everything that is shared, as it is now. */
    read(): Data {
      return parseData({ ...meta(), settings: settings(), sites: sites.all(), history: history.all() });
    },

    /** Takes what came out of a merge. The settings that stay on the device are left as they are. */
    write(data: Data): void {
      write(SETTINGS, parseSettings({ ...settings(), ...data.settings }));
      write(SITES, data.sites);
      write(HISTORY, data.history);
      write(META, { settingsAt: data.settingsAt, sitesAt: data.sitesAt, removed: data.removed, cleared: data.cleared });
    },

    /**
     * On leaving an account: the history goes with the account and is taken off this device, without
     * being marked as removed (it stays in the account). The sites and the look stay.
     */
    leave(): void {
      write(HISTORY, []);
      write(META, NEW);
    },
  };
}

export type DeviceStore = ReturnType<typeof createDevice>;
