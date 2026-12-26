import { describe, expect, it } from 'vitest';
import { cleanVisit, createHistory } from '../../src/shared/history';
import { cleanIcon, iconSources, pickIcon } from '../../src/shared/icon';
import { createSites } from '../../src/shared/sites';

function storage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => void (data[key] = value) };
}
const link = (href: string, sizes = '', rel = 'icon') => ({ rel, href, sizes });
const BASE = 'https://film.test/izle/bir-film';

describe('the icon of a site', () => {
  it('is a web address of a sensible length and nothing else', () => {
    expect(cleanIcon('https://a.test/fav.png')).toBe('https://a.test/fav.png');
    expect(cleanIcon('http://a.test/fav.ico')).toBe('http://a.test/fav.ico');
    for (const bad of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'file:///etc/passwd', 'ftp://a.test/x', '//a.test/x', 'https://', '', 7, null, undefined, {}]) {
      expect(cleanIcon(bad), String(bad)).toBeNull();
    }
    expect(cleanIcon(`https://a.test/${'x'.repeat(1000)}`)).toBeNull();
  });

  it('is the smallest one that is big enough for a tile, or else the biggest there is', () => {
    expect(pickIcon([link('/16.png', '16x16'), link('/64.png', '64x64'), link('/180.png', '180x180', 'apple-touch-icon')], BASE)).toBe('https://film.test/64.png');
    expect(pickIcon([link('/16.png', '16x16'), link('/32.png', '32x32')], BASE)).toBe('https://film.test/32.png');
    expect(pickIcon([link('/a.svg', 'any')], BASE)).toBe('https://film.test/a.svg');
    expect(pickIcon([link('/a.png', '48x48 96x96'), link('/b.png', '32x32')], BASE)).toBe('https://film.test/a.png');
  });

  it('takes one that names no size for what it usually is', () => {
    const touch = link('/touch.png', '', 'apple-touch-icon');
    expect(pickIcon([link('/32.png', '32x32'), touch], BASE)).toBe('https://film.test/touch.png');
    expect(pickIcon([link('/f.ico'), link('/48.png', '48x48'), touch], BASE)).toBe('https://film.test/touch.png');
    expect(pickIcon([link('/f.ico'), link('/48.png', '48x48')], BASE)).toBe('https://film.test/48.png');
    expect(pickIcon([link('/32.png', '32x32'), link('/mark.svg?v=2')], BASE)).toBe('https://film.test/mark.svg?v=2');
  });

  it('is found by the words of rel, however they are cased or joined', () => {
    expect(pickIcon([link('/x.png', '64x64', 'shortcut icon')], BASE)).toBe('https://film.test/x.png');
    expect(pickIcon([link('/x.png', '64x64', 'ICON')], BASE)).toBe('https://film.test/x.png');
    expect(pickIcon([link('/x.css', '', 'stylesheet'), link('/y.png', '64x64', 'preload')], BASE)).toBe('https://film.test/favicon.ico');
  });

  it('is read against the page, and is the one every site may have when none is named', () => {
    expect(pickIcon([link('fav.png', '64x64')], BASE)).toBe('https://film.test/izle/fav.png');
    expect(pickIcon([link('//cdn.test/fav.png', '64x64')], BASE)).toBe('https://cdn.test/fav.png');
    expect(pickIcon([], BASE)).toBe('https://film.test/favicon.ico');
    expect(pickIcon([], 'http://192.168.1.5:8080/a')).toBe('http://192.168.1.5:8080/favicon.ico');
  });

  it('is never a script or an inline image, whatever a page says', () => {
    expect(pickIcon([link('javascript:alert(1)', '64x64'), link('data:image/png;base64,AAAA', '64x64')], BASE)).toBe('https://film.test/favicon.ico');
    expect(pickIcon([link('https://', '64x64')], BASE)).toBe('https://film.test/favicon.ico');
    expect(pickIcon([], 'about:blank')).toBeNull();
  });
});

describe('where a site’s icon is looked for', () => {
  const root = ['https://film.test/apple-touch-icon.png', 'https://film.test/favicon.ico'];

  it('is what a visit showed first, then the two addresses at the root of the site', () => {
    expect(iconSources(BASE, 'https://cdn.test/i.png')).toEqual(['https://cdn.test/i.png', ...root]);
    expect(iconSources(BASE)).toEqual(root);
  });

  it('asks for the bigger root icon before a plain favicon.ico, and for nothing twice', () => {
    expect(iconSources(BASE, 'https://film.test/favicon.ico')).toEqual(root);
    expect(iconSources(BASE, 'https://film.test/apple-touch-icon.png')).toEqual(root);
  });

  it('is nowhere but on the web', () => {
    expect(iconSources('about:blank')).toEqual([]);
    expect(iconSources('file:///etc/passwd', 'javascript:1')).toEqual([]);
    expect(iconSources(BASE, 'data:image/png;base64,AAAA')).toEqual(root);
  });
});

describe('an icon in a visit', () => {
  const base = { url: 'https://a.test/x', title: 'A', at: 5 };
  it('is kept when it is a web address, and dropped otherwise', () => {
    expect(cleanVisit({ ...base, icon: 'https://a.test/f.png' })).toEqual({ ...base, icon: 'https://a.test/f.png' });
    expect(cleanVisit({ ...base, icon: 'javascript:1' })).toEqual(base);
    expect(cleanVisit({ ...base, icon: 4 })).toEqual(base);
  });

  it('stays with the page until a newer visit names another', () => {
    const history = createHistory(storage(), 'h', 10);
    history.add([{ ...base, icon: 'https://a.test/old.png' }]);
    history.add([{ ...base, at: 9 }]);
    expect(history.all()[0]!.icon).toBe('https://a.test/old.png');
    history.add([{ ...base, at: 12, icon: 'https://a.test/new.png' }]);
    expect(history.all()[0]!.icon).toBe('https://a.test/new.png');
  });
});

describe('the icons of the sites on the start screen', () => {
  const sites = () => createSites(storage(), 's', 10, 'old');
  const seen = (url: string, at: number, icon?: string) => ({ url, title: '', at, ...(icon ? { icon } : {}) });

  it('are learnt from visits to any page of the site, the newest visit deciding', () => {
    const list = sites();
    list.add('https://film.test/', 'Film');
    list.add('https://other.test/', 'Other');
    list.learnIcons([seen('https://film.test/izle/1', 10, 'https://film.test/a.png'), seen('https://film.test/izle/2', 20, 'https://film.test/b.png'), seen('https://stranger.test/', 30, 'https://stranger.test/s.png')]);
    expect(list.all().map((site) => site.icon)).toEqual(['https://film.test/b.png', undefined]);
  });

  it('are kept when the viewer renames or edits a site, as long as it stays the same site', () => {
    const list = sites();
    list.add('https://film.test/', 'Film');
    list.learnIcons([seen('https://film.test/', 1, 'https://film.test/a.png')]);
    list.add('https://film.test/', 'Film 2');
    expect(list.all()[0]).toMatchObject({ name: 'Film 2', icon: 'https://film.test/a.png' });
    list.update('https://film.test/', 'https://film.test/start', 'Film 3');
    expect(list.all()[0]).toMatchObject({ name: 'Film 3', icon: 'https://film.test/a.png' });
    list.update('https://film.test/start', 'https://new.test/', 'Yeni');
    expect(list.all()[0]!.icon).toBeUndefined();
  });

  it('survive a restart, and a damaged one is left out', () => {
    const store = storage();
    const list = createSites(store, 's', 10, 'old');
    list.add('https://film.test/', 'Film');
    list.learnIcons([seen('https://film.test/', 1, 'https://film.test/a.png')]);
    expect(createSites(store, 's', 10, 'old').all()[0]!.icon).toBe('https://film.test/a.png');
    const damaged = storage({ s: JSON.stringify([{ url: 'https://film.test/', name: 'Film', icon: 'javascript:1' }]) });
    expect(createSites(damaged, 's', 10, 'old').all()[0]).toEqual({ url: 'https://film.test/', name: 'Film' });
  });
});
