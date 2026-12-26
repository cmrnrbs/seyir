import { type BridgeClass, bridgeClass, openInBrowserApp } from '../shared/luna';

// With the app's normal trust level every page gets the TV's service bridge, and a page that calls it
// learns the TV model, its network settings and its device id. Taking it away
// only helps in part: this script runs after the page's first scripts and never in frames, so a script
// that started earlier, or an ad frame, can still use it.
// The bridge has two names: PalmServiceBridge, and WebOSServiceBridge, which this TV's firmware answers
// to as well. Taking only the first away left the second open (measured: a site read the model name).
const BRIDGE = ['PalmServiceBridge', 'WebOSServiceBridge', 'webOSSystem', 'PalmSystem'];

/** Kept out of the page's reach, for the few calls we make ourselves. */
let kept: BridgeClass | null = null;

/**
 * The platform defines window.devicePixelRatio on every page as a getter that reads the pixel ratio from
 * the global webOSSystem. Without that global, which is what removing the bridge leaves, every read of
 * devicePixelRatio throws a ReferenceError, and scripts that measure the screen (layout code, players, and
 * the checks that sites such as Cloudflare run to tell a browser from a bot) stop working or fail the check.
 * So the getter is replaced by one that asks the object we keep, and that gives the page only a number.
 */
function keepPixelRatio(system: any): void {
  const page = window as any;
  const original = Object.getOwnPropertyDescriptor(page, 'devicePixelRatio');
  // Not the platform's getter (a page that has none of it): nothing is broken, so nothing is changed.
  if (!original?.get || !/webOSSystem|PalmSystem/.test(Function.prototype.toString.call(original.get))) return;
  Object.defineProperty(page, 'devicePixelRatio', {
    configurable: true,
    enumerable: original.enumerable ?? true,
    get() {
      try {
        const ratio = Number(system.devicePixelRatio());
        return ratio > 0 ? ratio : 1;
      } catch {
        return 1;
      }
    },
    // Like the real one, which a page may overwrite with a plain value.
    set(value: unknown) {
      Object.defineProperty(page, 'devicePixelRatio', { value, writable: true, configurable: true, enumerable: true });
    },
  });
}

/** Removes the bridge from the page and returns the system object, for our own use (see shared/handoff.ts). */
export function takeBridge(): object | null {
  const page = window as any;
  const system = page.webOSSystem ?? page.PalmSystem ?? null;
  kept = bridgeClass(page);
  // Before the bridge goes: the getter is read by its own text, which names the bridge.
  if (system && typeof system.devicePixelRatio === 'function') keepPixelRatio(system);
  for (const name of BRIDGE) {
    try {
      delete page[name];
    } catch {
      // A property that cannot be removed stays.
    }
  }
  return system;
}

/**
 * Hands a page to the TV's own browser, which sends its own identity and browser hints. Some sites
 * (Cloudflare checks, mostly) do not accept the identity the platform gives apps, and only the viewer's
 * choice of this can open them. Resolves to whether the TV took the request.
 */
export const openInTvBrowser = (url: string): Promise<boolean> => openInBrowserApp(kept, url);
