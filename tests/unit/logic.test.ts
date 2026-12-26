import { describe, expect, it } from 'vitest';
import { isRejectLabel } from '../../src/inject/consent';
import { formatTime, seekTarget } from '../../src/inject/video/time';
import { createMatcher } from '../../src/shared/filters';
import { isSameSite, siteOf } from '../../src/shared/site';
import { nearest } from '../../src/shared/spatial';
import { createList } from '../../src/shared/store';
import base from '../../filters/base.json';
import easylist from '../../filters/easylist.json';
import { convert } from '../../tools/build-filters.mjs';

describe('site', () => {
  it.each([
    ['www.example.com', 'example.com'],
    ['a.b.example.com.tr', 'example.com.tr'],
    ['video.example.co.uk', 'example.co.uk'],
    ['192.168.1.5', '192.168.1.5'],
  ])('%s belongs to %s', (host, site) => {
    expect(siteOf(host)).toBe(site);
  });

  it('tells two sites under com.tr apart', () => {
    expect(isSameSite('https://a.com.tr/', 'https://b.com.tr/')).toBe(false);
    expect(isSameSite('https://m.a.com.tr/', 'https://a.com.tr/x')).toBe(true);
  });

  it('tells the sites of two people on a shared host apart', () => {
    expect(isSameSite('https://a.github.io/', 'https://b.github.io/')).toBe(false);
    expect(isSameSite('https://x.a.github.io/', 'https://a.github.io/page')).toBe(true);
    expect(isSameSite('https://a.github.io/', 'https://github.io/')).toBe(false);
  });
});

describe('spatial', () => {
  const box = (left: number, top: number) => ({ left, top, width: 100, height: 40 });
  const grid = [box(0, 0), box(120, 0), box(0, 60), box(120, 60)];

  it('moves to the neighbour in each direction', () => {
    expect(nearest(grid[0]!, grid, 'right')).toBe(1);
    expect(nearest(grid[0]!, grid, 'down')).toBe(2);
    expect(nearest(grid[3]!, grid, 'left')).toBe(2);
    expect(nearest(grid[3]!, grid, 'up')).toBe(1);
  });

  it('goes along a row of buttons rather than to a wide box above it', () => {
    const form = [{ left: 0, top: 0, width: 600, height: 50 }, { left: 0, top: 80, width: 90, height: 45 }, { left: 490, top: 80, width: 110, height: 45 }];
    expect(nearest(form[1]!, form, 'right')).toBe(2);
    expect(nearest(form[2]!, form, 'left')).toBe(1);
    expect(nearest(form[2]!, form, 'up')).toBe(0);
    // Without anything more in the row, the nearest one on that side will do.
    expect(nearest(form[1]!, form.slice(0, 2), 'right')).toBe(0);
  });

  it('reports that nothing lies beyond the edge', () => {
    expect(nearest(grid[0]!, grid, 'left')).toBe(-1);
    expect(nearest(grid[0]!, grid, 'up')).toBe(-1);
  });
});

describe('store', () => {
  it('keeps the newest first, without repeats, up to the limit', () => {
    const data = new Map<string, string>();
    const list = createList({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }, 'k', 2);
    for (const url of ['a', 'b', 'a', 'c']) list.add(url);
    expect(list.all()).toEqual(['c', 'a']);
    list.remove('c');
    expect(list.all()).toEqual(['a']);
  });

  it('survives damaged storage', () => {
    expect(createList({ getItem: () => '{oops', setItem: () => {} }, 'k', 2).all()).toEqual([]);
  });
});

describe('filters', () => {
  const rules = convert(
    [
      '! comment',
      '||ads.example^',
      '||tracker.example^$third-party',
      '||window.example^$popup',
      '||window.example^$third-party,popup',
      '||ads.example^$popup',
      '||cdn.example/banner.js',
      '@@||good.example^',
      '##.ad-box',
      'film.example,other.example##.film-ad',
      '~kept.example##.sometimes',
      '##div:has-text(Reklam)',
    ].join('\n'),
  );

  it('keeps whole hosts and plain hiding rules only', () => {
    expect(rules).toEqual({
      hosts: ['ads.example', 'tracker.example'],
      windowHosts: ['window.example'],
      allowed: [],
      selectors: ['.ad-box'],
      siteSelectors: { 'film.example': ['.film-ad'], 'other.example': ['.film-ad'] },
      siteExceptions: {},
      noGeneric: [],
    });
  });

  it('takes a window at a host for an ad where the list says so', () => {
    expect(createMatcher(rules).isAd('https://x.window.example/', 'https://film.example/')).toBe(true);
  });

  it('turns the exceptions for blocked hosts into rules for the browser', () => {
    const list = convert(
      [
        '||ads.example^',
        '@@||cdn.ads.example/Player.js$script,third-party,domain=Film.example|~old.film.example',
        '@@||ads.example/img/*$image,xmlhttprequest',
        '@@||ads.example/click$popup',
        '@@||other.example/ads.js$script',
        '@@||ads.example^$generichide',
      ].join('\n'),
    );
    expect(list.allowed).toEqual([
      { urlFilter: '||cdn.ads.example/player.js', resourceTypes: ['script'], initiatorDomains: ['film.example'], excludedInitiatorDomains: ['old.film.example'] },
      { urlFilter: '||ads.example/img/*', resourceTypes: ['image', 'xmlhttprequest'] },
    ]);
  });

  it('honours the exceptions that stop rules breaking a site', () => {
    const list = convert(
      ['##.ad-box', '##.gone', '#@#.gone', 'film.example##.film-ad', 'shop.example#@#.ad-box', '@@||plain.example^$generichide'].join('\n'),
    );
    const matcher = createMatcher(list);
    expect(matcher.selectorsFor('film.example')).toEqual(['.ad-box', '.film-ad']);
    expect(matcher.selectorsFor('www.shop.example')).toEqual([]);
    expect(matcher.selectorsFor('plain.example')).toEqual([]);
  });

  it('leaves the checks between a viewer and a site alone', () => {
    const matcher = createMatcher(base, easylist);
    for (const host of ['challenges.cloudflare.com', 'static.cloudflareinsights.com', 'js.hcaptcha.com', 'www.google.com', 'www.gstatic.com', 'www.recaptcha.net']) {
      expect(matcher.isAd(`https://${host}/api.js`, 'https://film.example/')).toBe(false);
    }
  });

  it("never treats a site's own requests as ads", () => {
    const matcher = createMatcher(rules);
    expect(matcher.isAd('/banner.js', 'https://www.ads.example/')).toBe(false);
    expect(matcher.isAd('https://cdn.ads.example/a.js', 'https://ads.example/')).toBe(false);
    expect(matcher.isAd('https://ads.example/a.js', 'https://film.example/')).toBe(true);
  });

  it('matches subdomains and picks the selectors of the site', () => {
    const matcher = createMatcher(rules);
    expect(matcher.isAd('https://x.ads.example/p')).toBe(true);
    expect(matcher.isAd('https://notads.example/p')).toBe(false);
    expect(matcher.isAd('javascript:void 0')).toBe(false);
    expect(matcher.selectorsFor('www.film.example')).toEqual(['.ad-box', '.film-ad']);
    expect(matcher.selectorsFor('constructor')).toEqual(['.ad-box']);
  });
});

describe('cookie banner labels', () => {
  it.each(['Reject all', 'Decline', 'Tümünü Reddet', 'TÜMÜNÜ REDDET', 'Reddet', 'KABUL ETMİYORUM', 'Sadece gerekli çerezler', 'Only necessary', 'DECLINE'])(
    'treats "%s" as refusing',
    (label) => expect(isRejectLabel(label)).toBe(true),
  );

  it.each(['Accept all', 'Tümünü Kabul Et', 'Kabul ediyorum', 'Ayarlar', 'Necessary', 'Reject this offer and continue to the next page', ''])(
    'never presses "%s"',
    (label) => expect(isRejectLabel(label)).toBe(false),
  );
});

describe('video time', () => {
  it('formats and clamps', () => {
    expect([formatTime(5), formatTime(65), formatTime(3725), formatTime(NaN)]).toEqual(['0:05', '1:05', '1:02:05', '--:--']);
    expect(seekTarget(5, -10, 0, 100)).toBe(0);
    expect(seekTarget(95, 10, 0, 100)).toBe(100);
    expect(seekTarget(50, 10, 0, 100)).toBe(60);
  });
});
