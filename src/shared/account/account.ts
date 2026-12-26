// The account on a device: signing in and out, and keeping the device's copy and the account's in step.
// The same code runs on the TV and on the phone; each brings its storage and its vault (sealed.ts).
import type { AccountConfig } from './config';
import type { DeviceStore } from './device';
import { AccountError, type AccountProblem, createFirebase, type Fetch, type Tokens } from './firebase';
import { type Data, found, join, merge, parseData, same } from './model';
import { fromBase64, toBase64, type Vault } from './sealed';

export interface Session {
  uid: string;
  email: string;
  refreshToken: string;
  /** The key to the account's data, as base64. It stays on the device. */
  key: string;
  /** Whether this device has taken in the account's data at least once. */
  joined: boolean;
}

export interface SessionStore {
  load(): Promise<Session | null>;
  save(session: Session): Promise<void>;
  clear(): Promise<void>;
}

export interface AccountState {
  /** Null when signed out. */
  email: string | null;
  busy: boolean;
  problem: AccountProblem | null;
  /** When the device was last in step with the account. */
  syncedAt: number | null;
}

interface Options {
  config: AccountConfig;
  vault: Vault;
  device: DeviceStore;
  store: SessionStore;
  fetcher?: Fetch;
  now?: () => number;
  /** Called when a sync changed what the device holds. */
  onData?: () => void;
}

const problemOf = (error: unknown): AccountProblem => (error instanceof AccountError ? error.problem : 'server');
const MIN_PASSWORD = 8;

export function createAccount({ config, vault, device, store, fetcher, now = Date.now, onData }: Options) {
  const services = createFirebase(config, fetcher, now);
  let session: Session | null = null;
  let tokens: Tokens | null = null;
  let state: AccountState = { email: null, busy: false, problem: null, syncedAt: null };
  const listeners = new Set<() => void>();
  let running: Promise<void> | null = null;
  let again = false;
  /** Changes with every sign-in and sign-out, so that work begun before one does nothing after it. */
  let era = 0;

  const set = (patch: Partial<AccountState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };

  async function drop(problem: AccountProblem | null = null): Promise<void> {
    era++;
    session = null;
    tokens = null;
    set({ email: null, busy: false, problem, syncedAt: null });
    await store.clear();
  }

  async function idToken(current: Session): Promise<string> {
    if (!tokens || tokens.uid !== current.uid || tokens.expiresAt - now() < 60_000) {
      tokens = await services.refresh(current.refreshToken);
      if (tokens.refreshToken !== current.refreshToken) {
        current.refreshToken = tokens.refreshToken;
        await store.save(current);
      }
    }
    return tokens.idToken;
  }

  async function open(key: Uint8Array, payload: string): Promise<Data> {
    try {
      return parseData(JSON.parse(await vault.open(key, payload)));
    } catch {
      throw new AccountError('unreadable');
    }
  }

  /** One round: takes the account's copy, puts the two together, and writes each side that is behind. */
  async function round(current: Session, mine: number): Promise<void> {
    const key = fromBase64(current.key);
    for (let attempt = 0; ; attempt++) {
      const token = await idToken(current);
      const stored = await services.read(current.uid, token);
      const account = stored ? await open(key, stored.payload) : null;
      if (mine !== era) return;
      const local = device.read();
      const merged = !account ? found(local, now()) : current.joined ? merge(local, account) : join(local, account, now());
      if (!account || !same(merged, account)) {
        try {
          await services.write(current.uid, token, await vault.seal(key, JSON.stringify(merged)), stored?.updateTime ?? null);
        } catch (error) {
          // Another device wrote first: take its copy and try again.
          if (problemOf(error) === 'conflict' && attempt < 3) continue;
          throw error;
        }
      }
      if (mine !== era) return;
      // The viewer may have changed something while the network was busy.
      const before = device.read();
      const result = merge(before, merged);
      if (!same(result, before)) {
        device.write(result);
        onData?.();
      }
      if (!same(result, merged)) again = true;
      if (!current.joined) {
        current.joined = true;
        await store.save(current);
      }
      return;
    }
  }

  async function run(): Promise<void> {
    do {
      again = false;
      const current = session;
      if (!current) return;
      const mine = era;
      set({ busy: true });
      try {
        await round(current, mine);
        if (mine === era) set({ problem: null, syncedAt: now() });
      } catch (error) {
        if (mine !== era) continue;
        const problem = problemOf(error);
        // The password was changed elsewhere, or the account is gone: sign in again.
        if (problem === 'expired') await drop('expired');
        else set({ problem });
        return;
      }
    } while (again);
  }

  /** Brings the device and the account in step; calls while one runs are served by one more round. */
  function sync(): Promise<void> {
    if (running) {
      again = true;
      return running;
    }
    running = run().finally(() => {
      running = null;
      set({ busy: false });
    });
    return running;
  }

  async function begin(email: string, password: string, entry: Tokens, startOver: boolean): Promise<void> {
    const key = await vault.deriveKey(password, entry.uid);
    const stored = await services.read(entry.uid, entry.idToken);
    if (stored) {
      try {
        await open(key, stored.payload);
      } catch (error) {
        // Sealed with the password from before a reset: it can only be thrown away.
        if (!startOver) throw error;
        await services.remove(entry.uid, entry.idToken);
      }
    }
    era++;
    tokens = entry;
    session = { uid: entry.uid, email, refreshToken: entry.refreshToken, key: toBase64(key), joined: false };
    await store.save(session);
    set({ email, problem: null, syncedAt: null });
    await sync();
  }

  /** Runs what the viewer asked for; says whether it worked, and leaves why not in the state. */
  async function asked(work: () => Promise<void>): Promise<boolean> {
    set({ busy: true, problem: null });
    try {
      await work();
      return true;
    } catch (error) {
      set({ problem: problemOf(error) });
      return false;
    } finally {
      set({ busy: false });
    }
  }

  return {
    state: () => state,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** Takes up the sign-in kept on the device. */
    async start(): Promise<void> {
      const saved = await store.load();
      if (!saved || session) return;
      session = saved;
      set({ email: saved.email });
      await sync();
    },
    sync,
    signIn: (email: string, password: string, { startOver = false } = {}) =>
      asked(async () => begin(email.trim(), password, await services.signIn(email.trim(), password), startOver)),
    signUp: (email: string, password: string) =>
      asked(async () => {
        if (password.length < MIN_PASSWORD) throw new AccountError('weakPassword');
        await begin(email.trim(), password, await services.signUp(email.trim(), password), false);
      }),
    resetPassword: (email: string) => asked(() => services.sendReset(email.trim())),
    /** Sends what is not sent yet, then forgets the account and takes its history off the device. */
    async signOut(): Promise<void> {
      if (!session) return;
      await sync().catch(() => {});
      await drop();
      device.leave();
      onData?.();
    },
    /** Removes the account and everything in it. What is on the device stays. */
    deleteAccount: (password: string) =>
      asked(async () => {
        if (!session) return;
        const fresh = await services.signIn(session.email, password);
        await services.remove(fresh.uid, fresh.idToken);
        await services.deleteUser(fresh.idToken);
        await drop();
      }),
  };
}

export type Account = ReturnType<typeof createAccount>;
