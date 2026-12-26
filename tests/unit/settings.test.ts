import { describe, expect, it } from 'vitest';
import { DEFAULTS, parseSettings } from '../../src/shared/settings';
import { createSites, siteName } from '../../src/shared/sites';

function storage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
}

describe('settings', () => {
  it('keeps what it knows and replaces the rest', () => {
    expect(parseSettings({ theme: 'light', accent: 'toString', search: 5, blockAds: false, showRecent: false, startPage: 'file:///etc' })).toEqual({
      ...DEFAULTS,
      theme: 'light',
      showRecent: false,
    });
    expect(parseSettings(null)).toEqual(DEFAULTS);
  });

  it('records the history unless told not to', () => {
    expect(DEFAULTS.recordHistory).toBe(true);
    expect(parseSettings({ recordHistory: false }).recordHistory).toBe(false);
    expect(parseSettings({ recordHistory: 'no' }).recordHistory).toBe(true);
  });
});

describe('start screen sites', () => {
  it('names a site after its address', () => {
    expect(siteName('https://www.example.com/')).toBe('example.com');
    expect(siteName('https://example.com/a/b?c=1')).toBe('example.com/a/b');
  });

  it('adds at the end, renames, moves and stays within its limit', () => {
    const sites = createSites(storage(), 'sites', 2, 'old');
    sites.add('https://a.test/');
    sites.add('https://b.test/', 'B');
    sites.add('https://c.test/');
    expect(sites.all().map((site) => site.name)).toEqual(['a.test', 'B']);
    sites.add('https://a.test/', 'A');
    sites.move('https://a.test/', 1);
    sites.move('https://a.test/', 1);
    expect(sites.all().map((site) => site.name)).toEqual(['B', 'A']);
    sites.update('https://a.test/', 'https://b.test/', 'Yeni');
    expect(sites.all()).toEqual([{ url: 'https://b.test/', name: 'Yeni' }]);
  });

  it('reads the old list of addresses and drops what is not a web address', () => {
    const sites = createSites(storage({ old: JSON.stringify(['https://a.test/', 'javascript:1']) }), 'sites', 5, 'old');
    expect(sites.all()).toEqual([{ url: 'https://a.test/', name: 'a.test' }]);
  });
});
