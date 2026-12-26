// A link sent to the TV from outside (a phone, a script): the launch parameter "target".
// webOS keeps an app's launch parameters on its window, not on the page, and any site can
// read what is there, so only addresses are accepted and each one is checked.
//
// The launch parameters come from webOSSystem, or, in an app of trust level "netcast" (which has
// no webOSSystem), from events and the NetCast object (checked on a TV).
// What the start screen leaves there for the sites (the theme and colour) is in handoff.ts.

import { canParse } from './parse';

const isWebAddress = (url: unknown): url is string =>
  typeof url === 'string' && /^https?:\/\//.test(url) && url.length <= 2000 && canParse(url);

/**
 * The link in launch parameters given as an object or as JSON text, if there is one.
 * webOS announces the parameters in the "webOSLaunch" and "webOSRelaunch" events (in
 * `detail`), which reach an app without webOSSystem too.
 */
export function linkIn(params: unknown): string | null {
  let value = params;
  try {
    if (typeof value === 'string') value = JSON.parse(value);
  } catch {
    return null;
  }
  const target = (value as { target?: unknown } | null)?.target;
  return isWebAddress(target) ? target : null;
}

/** The link the app was launched with, from where this device keeps the launch parameters. */
export function launchedWith(): string | null {
  const system = (window as any).webOSSystem ?? (window as any).PalmSystem;
  try {
    const link = linkIn(system?.launchParams);
    if (link) return link;
    // What an app of trust level "netcast" gets in place of webOSSystem.
    return linkIn((window as any).NetCast?.netCastLaunchParams?.());
  } catch {
    return null;
  }
}
