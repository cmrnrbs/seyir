export const DEFAULT_SEARCH = 'https://www.google.com/search?q=%s';

/**
 * A Cloudflare check can temporarily put a token in the address. Never replay it from
 * history or another browser. Leave live page requests alone, and preserve the original
 * encoding and order of every other parameter (a link may be signed).
 */
export function withoutChallengeParams(href: string): string {
  const start = href.indexOf('?');
  const hash = href.indexOf('#');
  if (start < 0 || (hash >= 0 && hash < start)) return href;
  const end = hash < 0 ? href.length : hash;
  const parts = href.slice(start + 1, end).split('&');
  const kept = parts.filter((part) => !new URLSearchParams(part).keys().next().value?.startsWith('__cf_chl'));
  if (kept.length === parts.length) return href;
  return href.slice(0, start) + (kept.length ? '?' + kept.join('&') : '') + href.slice(end);
}

// host.tld, localhost or IPv4, optionally followed by a port and a path.
const HOST_LIKE = /^(localhost|\d{1,3}(\.\d{1,3}){3}|([\p{L}\p{N}-]+\.)+\p{L}{2,})(:\d{1,5})?([/?#]\S*)?$/iu;
const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i;

function parse(address: string): string | null {
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

/**
 * Turns what the user typed into the address bar into a URL to open.
 * Only http and https are ever opened; anything else becomes a search.
 */
export function resolveInput(input: string, search: string = DEFAULT_SEARCH): string | null {
  const text = input.trim();
  if (!text) return null;

  let url: string | null = null;
  if (/^https?:\/\//i.test(text)) url = parse(text);
  else if (HOST_LIKE.test(text)) url = parse(`${LOCAL_HOST.test(text) ? 'http' : 'https'}://${text}`);

  return url ?? search.replace('%s', encodeURIComponent(text));
}
