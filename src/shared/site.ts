// A short stand-in for the public suffix list: second-level labels used under
// two-letter country codes, such as example.com.tr or example.co.uk.
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'gen', 'web', 'k12', 'av', 'bel', 'pol', 'tv', 'info']);

export function siteOf(hostname: string): string {
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':')) return hostname;
  const labels = hostname.split('.');
  const country = labels.at(-1)?.length === 2 && SECOND_LEVEL.has(labels.at(-2) ?? '');
  return labels.slice(country ? -3 : -2).join('.');
}

export function isSameSite(a: string, b: string): boolean {
  try {
    return siteOf(new URL(a).hostname) === siteOf(new URL(b).hostname);
  } catch {
    return false;
  }
}
