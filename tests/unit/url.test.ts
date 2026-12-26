import { describe, expect, it } from 'vitest';
import { resolveInput, withoutChallengeParams } from '../../src/shared/url';

const search = 'https://s.test/?q=%s';

describe('addresses reused outside a live Cloudflare check', () => {
  it.each([
    ['?__cf_chl_tk=a&__cf_chl_rt_tk=b#part', '#part'],
    ['?a=a%20b&__cf_chl_tk=c&a=~&flag&b=%2f', '?a=a%20b&a=~&flag&b=%2f'],
    ['?a=1&%5F%5Fcf_chl_tk=x#part', '?a=1#part'],
    ['?redirect=__cf_chl_tk&token=abc+123', '?redirect=__cf_chl_tk&token=abc+123'],
    ['?q=film#part?__cf_chl_tk=section', '?q=film#part?__cf_chl_tk=section'],
    ['#part?__cf_chl_tk=section', '#part?__cf_chl_tk=section'],
  ])('cleans %s without rewriting the rest of the address', (suffix, expected) => {
    const base = 'https://example.org/film';
    expect(withoutChallengeParams(base + suffix)).toBe(base + expected);
  });
});

describe('resolveInput', () => {
  it.each([
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'],
    ['  example.com  ', 'https://example.com/'],
    ['example.com.tr/film', 'https://example.com.tr/film'],
    ['192.168.1.20:8080/x', 'http://192.168.1.20:8080/x'],
    ['localhost:8080', 'http://localhost:8080/'],
  ])('opens %s', (input, url) => {
    expect(resolveInput(input, search)).toBe(url);
  });

  it.each(['kedi videoları', '3.14', 'javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,x', 'https://'])(
    'searches for %s instead of opening it',
    (input) => {
      expect(resolveInput(input, search)).toBe(`https://s.test/?q=${encodeURIComponent(input)}`);
    },
  );

  it('ignores empty input', () => {
    expect(resolveInput('   ', search)).toBeNull();
  });
});
