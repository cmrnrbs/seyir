// The two Firebase services an account needs, spoken to over their plain REST interface, so that the TV and
// the phone need no library: Authentication (email and password) and Firestore (one document per viewer,
// holding sealed text).
import type { AccountConfig } from './config';

export type AccountProblem =
  | 'badCredentials'
  | 'emailUsed'
  | 'weakPassword'
  | 'badEmail'
  | 'tooMany'
  | 'offline'
  | 'expired'
  | 'conflict'
  | 'unreadable'
  | 'server';

export class AccountError extends Error {
  readonly problem: AccountProblem;
  constructor(problem: AccountProblem, detail = '') {
    super(detail ? `${problem}: ${detail}` : problem);
    this.name = 'AccountError';
    this.problem = problem;
  }
}

export interface Tokens {
  uid: string;
  idToken: string;
  refreshToken: string;
  /** When the id token stops working, in milliseconds. */
  expiresAt: number;
}

export interface Stored {
  payload: string;
  /** Changes with every write; a write names the one it replaces. */
  updateTime: string;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

const TIMEOUT = 15_000;

/** What the services' error words mean to us. */
function problemOf(status: number, code: string): AccountProblem {
  const word = code.split(/[ :]/)[0]!;
  if (['EMAIL_NOT_FOUND', 'INVALID_PASSWORD', 'INVALID_LOGIN_CREDENTIALS'].includes(word)) return 'badCredentials';
  if (word === 'EMAIL_EXISTS') return 'emailUsed';
  if (word === 'WEAK_PASSWORD') return 'weakPassword';
  if (word === 'INVALID_EMAIL' || word === 'MISSING_EMAIL') return 'badEmail';
  if (word === 'TOO_MANY_ATTEMPTS_TRY_LATER' || word === 'RESOURCE_EXHAUSTED' || status === 429) return 'tooMany';
  if (['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'INVALID_ID_TOKEN', 'USER_NOT_FOUND', 'USER_DISABLED', 'CREDENTIAL_TOO_OLD_LOGIN_AGAIN', 'UNAUTHENTICATED'].includes(word)) return 'expired';
  return 'server';
}

export function createFirebase(config: AccountConfig, fetcher: Fetch = (url, init) => fetch(url, init), now: () => number = Date.now) {
  async function send(url: string, init: RequestInit): Promise<{ status: number; body: any }> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), TIMEOUT);
    try {
      const response = await fetcher(url, { ...init, signal: stop.signal });
      const body = await response.json().catch(() => null);
      return { status: response.status, body };
    } catch (error) {
      throw new AccountError('offline', String(error));
    } finally {
      clearTimeout(timer);
    }
  }

  const failed = ({ status, body }: { status: number; body: any }) => {
    const error = body?.error;
    const code = String((typeof error === 'string' ? error : error?.message) || error?.status || '');
    return new AccountError(status === 401 ? 'expired' : problemOf(status, code), code || String(status));
  };

  const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function auth(action: string, body: unknown): Promise<any> {
    const answer = await send(`${config.authUrl}/accounts:${action}?key=${encodeURIComponent(config.apiKey)}`, json(body));
    if (answer.status !== 200) throw failed(answer);
    return answer.body;
  }

  const tokens = (uid: unknown, idToken: unknown, refreshToken: unknown, expiresIn: unknown): Tokens => {
    if (typeof uid !== 'string' || typeof idToken !== 'string' || typeof refreshToken !== 'string') throw new AccountError('server', 'incomplete answer');
    return { uid, idToken, refreshToken, expiresAt: now() + (Number(expiresIn) || 3600) * 1000 };
  };

  const enter = (action: 'signUp' | 'signInWithPassword') => async (email: string, password: string) => {
    const answer = await auth(action, { email, password, returnSecureToken: true });
    return tokens(answer?.localId, answer?.idToken, answer?.refreshToken, answer?.expiresIn);
  };

  const documentUrl = (uid: string) =>
    `${config.storeUrl}/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const bearer = (idToken: string) => ({ Authorization: `Bearer ${idToken}` });

  return {
    signUp: enter('signUp'),
    signIn: enter('signInWithPassword'),
    async refresh(refreshToken: string): Promise<Tokens> {
      const answer = await send(`${config.tokenUrl}?key=${encodeURIComponent(config.apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`,
      });
      if (answer.status !== 200) throw failed(answer);
      return tokens(answer.body?.user_id, answer.body?.id_token, answer.body?.refresh_token, answer.body?.expires_in);
    },
    async sendReset(email: string): Promise<void> {
      await auth('sendOobCode', { requestType: 'PASSWORD_RESET', email });
    },
    async deleteUser(idToken: string): Promise<void> {
      await auth('delete', { idToken });
    },

    async read(uid: string, idToken: string): Promise<Stored | null> {
      const answer = await send(documentUrl(uid), { headers: bearer(idToken) });
      if (answer.status === 404) return null;
      if (answer.status !== 200) throw failed(answer);
      const payload = answer.body?.fields?.data?.stringValue;
      return { payload: typeof payload === 'string' ? payload : '', updateTime: String(answer.body?.updateTime ?? '') };
    },
    /** Writes over the version named, or makes the document when there is none (`updateTime` null). */
    async write(uid: string, idToken: string, payload: string, updateTime: string | null): Promise<void> {
      const condition = updateTime ? `currentDocument.updateTime=${encodeURIComponent(updateTime)}` : 'currentDocument.exists=false';
      const answer = await send(`${documentUrl(uid)}?${condition}`, {
        method: 'PATCH',
        headers: { ...bearer(idToken), 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { data: { stringValue: payload } } }),
      });
      if (answer.status === 200) return;
      // Someone else wrote, made or removed it in the meantime.
      if (answer.status === 409 || answer.status === 404 || answer.body?.error?.status === 'FAILED_PRECONDITION') throw new AccountError('conflict');
      throw failed(answer);
    },
    async remove(uid: string, idToken: string): Promise<void> {
      const answer = await send(documentUrl(uid), { method: 'DELETE', headers: bearer(idToken) });
      if (answer.status !== 200 && answer.status !== 404) throw failed(answer);
    },
  };
}
