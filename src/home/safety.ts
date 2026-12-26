// Whether sites can be opened on this TV.
//
// On a rooted TV the Homebrew Channel runs a service that executes any command it is given, as root, without
// asking who is calling. A page opened in this app gets the app's service bridge, so
// there a site, or an advert in a frame on it, could take over the TV. Taking the bridge away from pages does
// not work reliably (inject/bridge.ts), so the app opens no site when it can reach that service itself: what
// this screen may call, a page may call.
import { bridgeClass, callService } from '../shared/luna';

export type Safety = 'safe' | 'exposed' | 'unknown';

const PROBE = 'luna://org.webosbrew.hbchannel.service/getConfiguration';
/** The errors that mean the service is not there for this app. Any other answer comes from the service itself. */
const OUT_OF_REACH = /service does not exist|denied method call|not permitted to send/i;

export function verdict(answer: string | null): Safety {
  if (answer === null) return 'unknown';
  try {
    const { returnValue, errorText } = JSON.parse(answer) as { returnValue?: unknown; errorText?: unknown };
    return returnValue === false && OUT_OF_REACH.test(String(errorText)) ? 'safe' : 'exposed';
  } catch {
    return 'unknown';
  }
}

export function checkSafety(timeout = 10_000): Promise<Safety> {
  const Bridge = bridgeClass();
  // Without a bridge (not a TV) pages have none either.
  if (!Bridge) return Promise.resolve('safe');
  return callService(Bridge, PROBE, {}, timeout).then(verdict);
}
