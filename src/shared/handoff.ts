// How the pages a site visit reach the start screen's history.
//
// The start screen and the sites are different origins, so they share nothing but the app
// window's launch parameters (webOSSystem.launchParams, checked on a TV).
// Every page can read that, so what a page leaves there is sealed with a key that only the
// start screen can open: ECDH on P-256 with a fresh key for each message, then AES-GCM. A page
// can see that visits were reported, not which. It can still wipe the list, or swap the key to
// its own for the pages that follow; the history is a convenience, not a record to rely on.
import { cleanVisit, type Visit } from './history';
import { parseSettings, type Settings } from './settings';
import type { KeyValue } from './store';

const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;
const AES = { name: 'AES-GCM', length: 256 } as const;
const KEY_BYTES = 65;
const IV_BYTES = 12;
/** What waits in the launch parameters for the start screen; the oldest are dropped. */
export const LOG_LIMIT = 80;

export interface System {
  launchParams?: unknown;
}

/**
 * What a page can ask of the start screen with a report, besides being listed in the history: "add"
 * puts the page among the sites of the start screen, "history" is for the page that is leaving to show
 * the History screen. A report with an action is a request of the viewer and is not recorded as a visit.
 */
export type Action = 'add' | 'history';
export type Report = Visit & { action?: Action };

function cleanReport(value: unknown): Report | null {
  const visit = cleanVisit(value);
  if (!visit) return null;
  const action = (value as { action?: unknown }).action;
  return action === 'add' || action === 'history' ? { ...visit, action } : visit;
}

/** What a page has to know of the viewer's settings: how the menu looks, and whether visits are kept at all. Not a secret, so not sealed. */
export type Look = Pick<Settings, 'theme' | 'accent' | 'language' | 'recordHistory'>;

/**
 * What waits in the launch parameters: the start screen's public key and look (it writes both), and
 * the sealed visits (the pages write those).
 */
export interface Box {
  key: JsonWebKey | null;
  log: string[];
  look: Look | null;
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

function paramsOf(system: System): Record<string, unknown> {
  try {
    const raw = system.launchParams;
    const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function readBox(system: System): Box {
  const box = paramsOf(system).tvb as { key?: unknown; log?: unknown; look?: unknown } | undefined;
  const key = box?.key && typeof box.key === 'object' ? (box.key as JsonWebKey) : null;
  const log = Array.isArray(box?.log) ? box.log.filter((item): item is string => typeof item === 'string' && item.length <= 4000) : [];
  // Only values we know get through: a page can write anything here.
  const { theme, accent, language, recordHistory } = parseSettings(box?.look);
  const look = box?.look && typeof box.look === 'object' ? { theme, accent, language, recordHistory } : null;
  return { key, log, look };
}

/** Writes the box and leaves the rest of the launch parameters as they were. */
export function writeBox(system: System, box: Box): void {
  system.launchParams = JSON.stringify({ ...paramsOf(system), tvb: box });
}

/** For a page: seals a visit so only the start screen can read it. */
export async function seal(publicKey: JsonWebKey, visit: Visit, action?: Action): Promise<string> {
  const subtle = crypto.subtle;
  const theirs = await subtle.importKey('jwk', publicKey, CURVE, false, []);
  const ours = await subtle.generateKey(CURVE, false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'ECDH', public: theirs }, ours.privateKey, AES, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const text = new TextEncoder().encode(JSON.stringify(action ? { ...visit, action } : visit));
  const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, text));
  const mine = new Uint8Array(await subtle.exportKey('raw', ours.publicKey));
  return toBase64(Uint8Array.from([...mine, ...iv, ...sealed]));
}

export interface Mailbox {
  publicKey: JsonWebKey;
  /** The report inside a sealed message, or null when it is not one of ours. */
  open(sealed: string): Promise<Report | null>;
}

/** For the start screen: the key pair, made on first use and kept in its own storage. */
export async function openMailbox(storage: KeyValue, name = 'tvb:mailbox'): Promise<Mailbox> {
  const subtle = crypto.subtle;
  let pair: { pub: JsonWebKey; priv: JsonWebKey } | null = null;
  try {
    const saved = JSON.parse(storage.getItem(name) ?? 'null');
    if (saved?.pub && saved?.priv) pair = saved;
  } catch {
    // A damaged entry is replaced.
  }
  if (!pair) {
    const made = await subtle.generateKey(CURVE, true, ['deriveKey']);
    pair = { pub: await subtle.exportKey('jwk', made.publicKey), priv: await subtle.exportKey('jwk', made.privateKey) };
    storage.setItem(name, JSON.stringify(pair));
  }
  const priv = await subtle.importKey('jwk', pair.priv, CURVE, false, ['deriveKey']);
  return {
    publicKey: pair.pub,
    async open(sealed) {
      try {
        const bytes = fromBase64(sealed);
        const theirs = await subtle.importKey('raw', bytes.slice(0, KEY_BYTES), CURVE, false, []);
        const key = await subtle.deriveKey({ name: 'ECDH', public: theirs }, priv, AES, false, ['decrypt']);
        const iv = bytes.slice(KEY_BYTES, KEY_BYTES + IV_BYTES);
        const text = await subtle.decrypt({ name: 'AES-GCM', iv }, key, bytes.slice(KEY_BYTES + IV_BYTES));
        return cleanReport(JSON.parse(new TextDecoder().decode(text)));
      } catch {
        return null;
      }
    },
  };
}
