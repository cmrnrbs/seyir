import { beforeAll, describe, expect, it } from 'vitest';
import { cleanVisit, createHistory, dayLabel, groupByDay, rangeStart } from '../../src/shared/history';
import { setLanguage } from '../../src/shared/i18n';

function storage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
}

// 21 December 2026, 15:00 on whatever clock the test runs.
const NOW = new Date(2026, 11, 21, 15, 0).getTime();
const HOUR = 3_600_000;
const visit = (url: string, hoursAgo: number, title = '') => ({ url, title, at: NOW - hoursAgo * HOUR });

describe('a visit', () => {
  it('keeps web addresses with a short, tidy title', () => {
    expect(cleanVisit({ url: 'https://a.test/x', title: '  Bir \n  film  ', at: 5 })).toEqual({ url: 'https://a.test/x', title: 'Bir film', at: 5 });
    expect(cleanVisit({ url: 'https://a.test/', title: 'x'.repeat(500), at: 5 })!.title).toHaveLength(200);
    expect(cleanVisit({ url: 'https://a.test/', at: 5 })!.title).toBe('');
  });

  it('drops what is not a visit', () => {
    for (const value of [
      null,
      'https://a.test/',
      { url: 'javascript:alert(1)', at: 5 },
      { url: 'file:///etc/passwd', at: 5 },
      { url: `https://a.test/${'x'.repeat(2000)}`, at: 5 },
      { url: 'https://a.test/', at: 'now' },
      { url: 'https://a.test/', at: 0 },
      { url: 'https://a.test/', at: NaN },
    ]) {
      expect(cleanVisit(value)).toBeNull();
    }
  });
});

describe('the history', () => {
  it('lists the newest first and each address once', () => {
    const history = createHistory(storage(), 'h', 10);
    history.add([visit('https://a.test/', 5, 'A'), visit('https://b.test/', 3, 'B')]);
    history.add([visit('https://a.test/', 1, 'A yeni')]);
    expect(history.all().map((item) => [item.url, item.title])).toEqual([
      ['https://a.test/', 'A yeni'],
      ['https://b.test/', 'B'],
    ]);
  });

  it('keeps a title until a better one comes', () => {
    const history = createHistory(storage(), 'h', 10);
    history.add([visit('https://a.test/', 2, 'Film')]);
    history.add([visit('https://a.test/', 1, '')]);
    expect(history.all()).toEqual([visit('https://a.test/', 1, 'Film')]);
  });

  it('stays within its limit by dropping the oldest', () => {
    const history = createHistory(storage(), 'h', 2);
    history.add([visit('https://a.test/', 3), visit('https://b.test/', 2), visit('https://c.test/', 1)]);
    expect(history.all().map((item) => item.url)).toEqual(['https://c.test/', 'https://b.test/']);
  });

  it('ignores damaged storage and entries that are not visits', () => {
    expect(createHistory(storage({ h: '{oops' }), 'h', 3).all()).toEqual([]);
    const mixed = JSON.stringify([visit('https://a.test/', 1), { url: 'javascript:1', at: 1 }, 7]);
    expect(createHistory(storage({ h: mixed }), 'h', 3).all()).toEqual([visit('https://a.test/', 1)]);
  });

  it('removes one address', () => {
    const history = createHistory(storage(), 'h', 10);
    history.add([visit('https://a.test/', 2), visit('https://b.test/', 1)]);
    history.remove('https://a.test/');
    expect(history.all().map((item) => item.url)).toEqual(['https://b.test/']);
  });

  it('counts and clears from a time on, and says what it removed', () => {
    const history = createHistory(storage(), 'h', 10);
    history.add([visit('https://a.test/', 50), visit('https://b.test/', 5), visit('https://c.test/', 0.5)]);
    const from = rangeStart('hour', NOW);
    expect(history.since(from)).toHaveLength(1);
    expect(history.clear(from).map((item) => item.url)).toEqual(['https://c.test/']);
    expect(history.all().map((item) => item.url)).toEqual(['https://b.test/', 'https://a.test/']);
    expect(history.clear()).toHaveLength(2);
    expect(history.all()).toEqual([]);
  });
});

describe('ranges and days', () => {
  beforeAll(() => setLanguage('tr'));

  it('starts each range where it should', () => {
    expect(rangeStart('hour', NOW)).toBe(NOW - HOUR);
    expect(rangeStart('week', NOW)).toBe(NOW - 7 * 24 * HOUR);
    expect(rangeStart('day', NOW)).toBe(new Date(2026, 11, 21).getTime());
    expect(rangeStart('all', NOW)).toBeUndefined();
  });

  it('names days', () => {
    expect(dayLabel(NOW - HOUR, NOW)).toBe('Bugün');
    expect(dayLabel(new Date(2026, 11, 20, 23, 0).getTime(), NOW)).toBe('Dün');
    expect(dayLabel(new Date(2026, 11, 14, 12, 0).getTime(), NOW)).toBe('14 Aralık Pazartesi');
  });

  it('groups the list by day in the order it came', () => {
    const list = [visit('https://a.test/', 1), visit('https://b.test/', 2), visit('https://c.test/', 20), visit('https://d.test/', 200)];
    const groups = groupByDay(list, NOW);
    expect(groups.map((group) => [group.label, group.visits.length])).toEqual([
      ['Bugün', 2],
      ['Dün', 1],
      ['13 Aralık Pazar', 1],
    ]);
  });
});
