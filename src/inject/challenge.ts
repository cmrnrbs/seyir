import { withoutChallengeParams } from '../shared/url';

const WINDOW_MS = 10 * 60 * 1000;
const KEY = 'tvb:challenges';

/** An interstitial loads an orchestrator on its own origin. Ordinary Turnstile widgets and jsd/ do not. */
function isChallengePage(): boolean {
  const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  // Older webOS engines may not expose a status. On newer ones, ignore lookalikes in successful pages.
  const status = navigation?.responseStatus;
  if (status && status < 400) return false;
  const isOrchestrator = (src: string) => {
    if (!src.startsWith(location.origin + '/cdn-cgi/challenge-platform/')) return false;
    return new URL(src).pathname.includes('/orchestrate/');
  };
  if ([...document.scripts].some((script) => isOrchestrator(script.src))) return true;
  // The page may already have removed the script by the time webOS injects us.
  return status === 403 && performance.getEntriesByType('resource').some((entry) => isOrchestrator(entry.name));
}

/**
 * Once per document. Session storage is already scoped to this origin. A normal page
 * ends the sequence, even if another check appears within the ten-minute window.
 */
export function challengeState(now = Date.now()): 'none' | 'first' | 'repeated' {
  const checking = isChallengePage();
  try {
    if (!checking) {
      sessionStorage.removeItem(KEY);
      return 'none';
    }
    const saved = sessionStorage.getItem(KEY);
    // Save first so corrupt state repairs itself. Never store a query or challenge token.
    sessionStorage.setItem(KEY, JSON.stringify({ path: location.pathname, at: now }));
    const last = saved && JSON.parse(saved);
    if (last?.path === location.pathname && typeof last.at === 'number' && now >= last.at && now - last.at < WINDOW_MS) {
      return 'repeated';
    }
  } catch {
    // Storage may be unavailable. Still leave the check itself alone.
  }
  return checking ? 'first' : 'none';
}

/** A user-requested retry. Replacing an identical URL with a fragment only scrolls the page. */
export function retryChallenge(): void {
  const target = withoutChallengeParams(location.href);
  if (target === location.href) location.reload();
  else location.replace(target);
}

/** The address to hand over: what the viewer asked for, without the check's own parameters. */
export function addressToHandOver(href = location.href): string {
  const url = new URL(href);
  if (url.hash === '#tvb-play') url.hash = '';
  return withoutChallengeParams(url.href);
}
