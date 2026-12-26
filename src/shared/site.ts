// A short stand-in for the public suffix list: second-level labels used under
// two-letter country codes, such as example.com.tr or example.co.uk.
const SECOND_LEVEL = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'gen', 'web', 'k12', 'av', 'bel', 'pol', 'tv', 'info']);

// Hosts that give each customer a name of their own: a.github.io and b.github.io are two people's sites. The common ones
// of the public suffix list (https://publicsuffix.org).
const SHARED = new Set([
  'altervista.org', 'appspot.com', 'azurewebsites.net', 'blogspot.com', 'carrd.co', 'cloudfront.net', 'deno.dev', 'firebaseapp.com',
  'fly.dev', 'framer.website', 'github.io', 'gitlab.io', 'herokuapp.com', 'myshopify.com', 'netlify.app', 'onrender.com', 'pages.dev',
  'r2.dev', 'readthedocs.io', 'repl.co', 'replit.app', 'streamlit.app', 'surge.sh', 'translate.goog', 'vercel.app', 'web.app',
  'webflow.io', 'wixsite.com', 'workers.dev',
]);

export function siteOf(hostname: string): string {
  if (/^[\d.]+$/.test(hostname) || hostname.includes(':')) return hostname;
  const labels = hostname.split('.');
  const country = labels.at(-1)?.length === 2 && SECOND_LEVEL.has(labels.at(-2) ?? '');
  return labels.slice(country || SHARED.has(labels.slice(-2).join('.')) ? -3 : -2).join('.');
}

export function isSameSite(a: string, b: string): boolean {
  try {
    return siteOf(new URL(a).hostname) === siteOf(new URL(b).hostname);
  } catch {
    return false;
  }
}
