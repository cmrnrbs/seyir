// Navigations the user asked for through us, so the redirect guard lets them pass.
const allowed = new Set<string>();

export function allow(url: string): void {
  allowed.add(new URL(url, location.href).href);
}

export function consumeAllowed(url: string): boolean {
  return allowed.delete(url);
}

export function go(url: string): void {
  allow(url);
  location.assign(url);
}

/**
 * Returns to the first page of this session, which is the app's start page.
 * How webOS treats this from an outside site is still to be checked on a TV.
 */
export function goHome(): void {
  let steps = history.length - 1;
  let timer = 0;
  // history.go does nothing when it asks for more steps than exist behind us.
  const attempt = () => {
    if (steps < 1) return;
    history.go(-steps);
    steps -= 1;
    timer = window.setTimeout(attempt, 400);
  };
  window.addEventListener('pagehide', () => clearTimeout(timer), { once: true });
  attempt();
}
