// Keeps ads from taking the screen over. On a TV a new window replaces the page, so
// popups and scripted redirects to other sites are stopped unless the viewer asks.
import type { Matcher } from '../shared/filters';
import { t } from '../shared/i18n';
import { isSameSite } from '../shared/site';
import { consumeAllowed, go } from './navigate';
import type { Ui } from './ui';

/** Looks enough like a window that ad scripts do not retry or complain. */
function fakeWindow(): Window {
  const nothing = () => {};
  return {
    closed: false,
    focus: nothing,
    blur: nothing,
    close: nothing,
    postMessage: nothing,
    location: { href: '', assign: nothing, replace: nothing },
    document: document.implementation.createHTMLDocument(),
  } as unknown as Window;
}

/** An invisible layer over the whole screen, there to catch the first click. */
function isClickTrap(element: HTMLElement): boolean {
  if (element === document.body || element === document.documentElement) return false;
  const box = element.getBoundingClientRect();
  if (box.width < innerWidth * 0.9 || box.height < innerHeight * 0.9) return false;
  const style = getComputedStyle(element);
  if (style.position !== 'fixed' && style.position !== 'absolute') return false;
  if (element instanceof HTMLVideoElement) return false;
  if (Number(style.opacity) < 0.1) return true;
  return (
    style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
    style.backgroundImage === 'none' &&
    !element.textContent?.trim() &&
    !element.querySelector('img, video, canvas, iframe, input, button, svg')
  );
}

/** The part of the page that a press at this spot would reach. */
const reached = (layer: HTMLElement, x: number, y: number) => (layer.getRootNode() as Document | ShadowRoot).elementFromPoint(x, y);

/**
 * Something of the page lies over the layer: a menu or a window that closes with a press beside it. An ad's layer is
 * in front of everything.
 */
function hasMenuOver(layer: HTMLElement, own?: Element): boolean {
  const box = layer.getBoundingClientRect();
  const [left, top] = [Math.max(box.left, 0), Math.max(box.top, 0)];
  const [width, height] = [Math.min(box.right, innerWidth) - left, Math.min(box.bottom, innerHeight) - top];
  const steps = Array.from({ length: 16 }, (_, step) => (step + 0.5) / 16);
  return steps.some((x) =>
    steps.some((y) => {
      const over = reached(layer, left + width * x, top + height * y);
      return over !== null && over !== own && !layer.contains(over);
    }),
  );
}

export function installPopupGuard(ui: Pick<Ui, 'toast'> & Partial<Pick<Ui, 'root'>>, matcher: Matcher): void {
  const blocked = (url: string | null, reason: string) => {
    let host = '';
    try {
      host = url ? new URL(url).host : '';
    } catch {
      // Not an address we can name.
    }
    const offer = url && /^https?:/.test(url) && !matcher.isAd(url, location.href);
    ui.toast(host ? `${reason}: ${host}` : reason, offer ? { label: t('guard.openAnyway'), run: () => go(url) } : undefined);
  };

  window.open = ((url?: string | URL) => {
    let target: string | null = null;
    try {
      if (url && String(url) !== 'about:blank') target = new URL(url, location.href).href;
    } catch {
      // An invalid address opens nothing.
    }
    if (target && isSameSite(target, location.href)) go(target);
    else blocked(target, t('guard.popup'));
    return fakeWindow();
  }) as typeof window.open;

  window.addEventListener(
    'click',
    (event) => {
      const stop = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      const path = event.composedPath();
      const target = path[0];
      // The menu has a layer like that of its own (toolbar.ts).
      if (target instanceof HTMLElement && !(ui.root && path.includes(ui.root.host)) && isClickTrap(target)) {
        const remove = () => {
          target.remove();
          ui.toast(t('guard.adLayer'));
        };
        if (!hasMenuOver(target, ui.root?.host)) {
          stop();
          return remove();
        }
        // The press is the site's, to close its menu. A layer that is still in the way after that was an ad's.
        const { clientX, clientY } = event;
        window.setTimeout(() => {
          if (target.isConnected && reached(target, clientX, clientY) === target && isClickTrap(target)) remove();
        }, 600);
      }
      const link = path.find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
      if (!link || !/^https?:/.test(link.href)) return;
      if (matcher.isAd(link.href, location.href)) {
        stop();
        blocked(link.href, t('guard.adLink'));
      } else if (link.target === '_blank') {
        // Open it here instead, so that Back returns to this page.
        event.preventDefault();
        go(link.href);
      }
    },
    true,
  );

  // The Navigation API catches what scripts that ran before us can still do.
  const navigation = (window as any).navigation;
  navigation?.addEventListener('navigate', (event: any) => {
    const url: string = event.destination.url;
    if (!event.cancelable || event.hashChange || !/^https?:/.test(url)) return;
    if (event.navigationType !== 'push' && event.navigationType !== 'replace') return;
    if (consumeAllowed(url)) return;
    if (!matcher.isAd(url, location.href) && (event.userInitiated || isSameSite(url, location.href))) return;
    event.preventDefault();
    blocked(url, t('guard.redirect'));
  });
}
