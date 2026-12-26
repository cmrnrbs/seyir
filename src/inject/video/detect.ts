// Finding something to play: <video> elements, players in iframes, stream addresses.
import type { Matcher } from '../../shared/filters';

const MEDIA = /\.(m3u8|mpd|mp4|webm)(\?|#|$)/i;

function findVideos(root: Document | ShadowRoot = document): HTMLVideoElement[] {
  const found = [...root.querySelectorAll('video')];
  for (const element of root.querySelectorAll('*')) {
    if (element.shadowRoot && element.id !== 'tvb-ui') found.push(...findVideos(element.shadowRoot));
  }
  return found;
}

const area = (element: Element) => {
  const box = element.getBoundingClientRect();
  return box.width * box.height;
};

/** Big enough to be what the page is about, not a preview or a tracking pixel. */
export function isSubstantial(video: HTMLVideoElement): boolean {
  const box = video.getBoundingClientRect();
  return box.width >= 200 && box.height >= 120;
}

export function usableVideos(): HTMLVideoElement[] {
  return findVideos()
    .filter((video) => isSubstantial(video) || video.duration > 60)
    .sort((a, b) => area(b) - area(a));
}

export const hasSource = (video: HTMLVideoElement) =>
  Boolean(video.currentSrc || video.getAttribute('src') || video.querySelector('source'));

/** Frames made to play something, unlike an embedded map or comment box. */
export const looksLikePlayer = (frame: HTMLIFrameElement) => frame.allowFullscreen || /player|embed|video|watch/i.test(frame.src);

export function findPlayerFrames(matcher: Matcher): HTMLIFrameElement[] {
  const score = (frame: HTMLIFrameElement) =>
    area(frame) * (frame.allowFullscreen ? 2 : 1) * (/player|embed|video|watch/i.test(frame.src) ? 2 : 1);
  return [...document.querySelectorAll<HTMLIFrameElement>('iframe[src]')]
    .filter((frame) => {
      const box = frame.getBoundingClientRect();
      return /^https?:/.test(frame.src) && !matcher.isAd(frame.src, location.href) && box.width >= 300 && box.height >= 170;
    })
    .sort((a, b) => score(b) - score(a));
}

/**
 * Stream addresses the page has requested. Read from the browser's timing records,
 * so requests made before we were injected are included.
 */
export function findMediaUrls(matcher: Matcher): string[] {
  const urls = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name)
    .filter((name) => /^https?:/.test(name) && MEDIA.test(name) && !matcher.isAd(name, location.href));
  return [...new Set(urls.reverse())].slice(0, 4);
}

export function shortName(url: string): string {
  const { host, pathname } = new URL(url);
  return `${pathname.split('/').pop()?.slice(-40) ?? ''} (${host})`;
}
