// Calls of webOS services through the bridge the platform gives apps.

export interface ServiceBridge {
  onservicecallback: ((message: string) => void) | null;
  call(uri: string, payload: string): void;
}
export type BridgeClass = new () => ServiceBridge;

/** The TV's own browser, an app that handles a page the viewer wants to see in it. */
const TV_BROWSER = 'com.webos.app.browser';

/** The bridge goes by two names, and this TV's firmware answers to both. */
export const bridgeClass = (page: any = window): BridgeClass | null => page.WebOSServiceBridge ?? page.PalmServiceBridge ?? null;

/** Calls waiting for an answer: an object that nothing points to may be collected before the answer comes. */
const waiting = new Set<ServiceBridge>();

/** The service's answer as it came, or null when the call could not be made or nothing answered in time. */
export function callService(Bridge: BridgeClass, uri: string, payload: object, timeout: number): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const bridge = new Bridge();
      const timer = setTimeout(() => done(null), timeout);
      const done = (answer: string | null) => {
        clearTimeout(timer);
        waiting.delete(bridge);
        resolve(answer);
      };
      waiting.add(bridge);
      bridge.onservicecallback = done;
      bridge.call(uri, JSON.stringify(payload));
    } catch {
      resolve(null);
    }
  });
}

/** Hands a web page to the TV's own browser. Resolves to whether the TV took the request. */
export async function openInBrowserApp(Bridge: BridgeClass | null, url: string): Promise<boolean> {
  if (!Bridge || !/^https?:\/\//i.test(url)) return false;
  const answer = await callService(Bridge, 'luna://com.webos.applicationManager/launch', { id: TV_BROWSER, params: { target: url } }, 5000);
  try {
    return JSON.parse(answer ?? '').returnValue === true;
  } catch {
    return false;
  }
}
