// The icon a site names for itself, which the start screen shows next to the site. Nothing here asks a
// third party: the address comes from the page's own <link rel="icon">, and the start screen loads it from
// the site's own server, which has seen the viewer visit anyway.

import { canParse } from './parse';

export interface IconLink {
  rel: string;
  href: string;
  sizes: string;
}

const MAX_LENGTH = 1000;
/** What is big enough for a tile, and not more than a small image has to carry. */
export const WANTED = 64;

/** An address we may load as an image: plain web, not too long. */
export function cleanIcon(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_LENGTH || !/^https?:\/\//.test(value)) return null;
  return canParse(value) ? value : null;
}

/** Whether an address is of a drawing, which is sharp at any size. */
export const isVector = (href: string): boolean => /\.svg$/i.test(href.split(/[?#]/)[0]!);

/** The largest size a link names ("32x32 64x64" is 64; "any", which is for vector icons, is large). */
function sizeOf({ sizes, rel, href }: IconLink): number {
  const named = sizes
    .toLowerCase()
    .split(/\s+/)
    .map((size) => (size === 'any' ? 256 : Number(size.split('x')[0])))
    .filter((size) => Number.isFinite(size) && size > 0);
  if (named.length) return Math.max(...named);
  // One that does not say: a drawing, the big one for a phone's home screen, or else the usual small one.
  return isVector(href) ? 256 : /apple-touch-icon/i.test(rel) ? 180 : 32;
}

/**
 * The best of the icons a page names: the smallest that is big enough for a tile, or the biggest there
 * is. With none named, the icon every site may have at its root.
 */
export function pickIcon(links: IconLink[], base: string): string | null {
  const candidates = links
    .filter((link) => link.rel.toLowerCase().split(/\s+/).some((token) => ['icon', 'apple-touch-icon', 'apple-touch-icon-precomposed'].includes(token)))
    .flatMap((link) => {
      try {
        const href = new URL(link.href, base).href;
        return cleanIcon(href) ? [{ href, size: sizeOf(link) }] : [];
      } catch {
        return [];
      }
    });
  const enough = candidates.filter((candidate) => candidate.size >= WANTED).sort((a, b) => a.size - b.size);
  const best = enough[0] ?? candidates.sort((a, b) => b.size - a.size)[0];
  if (best) return best.href;
  try {
    return cleanIcon(new URL('/favicon.ico', base).href);
  } catch {
    return null;
  }
}

/**
 * Where the icon of a page's site may be, best first. `known` is what a visit showed. Behind it, and for a
 * site that has not been visited, are the two addresses a site may answer at without naming them. The
 * bigger of those comes first, also before a plain root favicon.ico that is known, which is often tiny.
 */
export function iconSources(url: string, known?: string): string[] {
  let touch: string | null = null;
  let plain: string | null = null;
  try {
    touch = cleanIcon(new URL('/apple-touch-icon.png', url).href);
    plain = cleanIcon(new URL('/favicon.ico', url).href);
  } catch {
    // Not an address with a root: there is only what is known.
  }
  const named = cleanIcon(known);
  return [...new Set([named === plain ? null : named, touch, plain])].filter((source): source is string => source !== null);
}

/** For a page: the icon it names for itself. */
export function pageIcon(): string | null {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel][href]')].map((link) => ({
    rel: link.getAttribute('rel') ?? '',
    href: link.getAttribute('href') ?? '',
    sizes: link.getAttribute('sizes') ?? '',
  }));
  // The tile that Windows shows for a site: 144 pixels wide, and often the only big one an older site names.
  const tile = document.querySelector<HTMLMetaElement>('meta[name="msapplication-TileImage" i][content]');
  if (tile) links.push({ rel: 'icon', href: tile.content, sizes: '144x144' });
  return pickIcon(links, document.baseURI);
}
