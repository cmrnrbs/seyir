// A stand-in for the two Firebase services the apps use (Authentication and Firestore over REST), kept in
// memory. For the tests, and for trying accounts out on this computer without a Firebase project:
//   node tools/fake-account.mjs            serves on http://localhost:8790
//   SEYIR_ACCOUNT_URL=http://localhost:8790 npm run build          a TV app that uses it
//   EXPO_PUBLIC_ACCOUNT_URL=http://localhost:8790 npm start        a phone app that uses it (in mobile/)
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function startFakeAccount(port = 0, log = () => {}) {
  /** email -> { uid, password } */
  const users = new Map();
  /** token -> uid */
  const idTokens = new Map();
  const refreshTokens = new Map();
  /** uid -> { data, updateTime } */
  const documents = new Map();
  let writes = 0;

  const issue = (uid) => {
    const idToken = `id-${randomUUID()}`;
    const refreshToken = `refresh-${randomUUID()}`;
    idTokens.set(idToken, uid);
    refreshTokens.set(refreshToken, uid);
    return { idToken, refreshToken };
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    let raw = '';
    for await (const piece of request) raw += piece;
    const answer = (status, body) => {
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      });
      response.end(body === undefined ? '' : JSON.stringify(body));
    };
    const error = (status, message, word) => answer(status, { error: { code: status, message, ...(word ? { status: word } : {}) } });
    if (request.method === 'OPTIONS') return answer(204);

    const auth = url.pathname.match(/^\/v1\/accounts:(\w+)$/);
    if (auth) {
      const body = JSON.parse(raw || '{}');
      const action = auth[1];
      log(`auth ${action}`);
      if (action === 'signUp') {
        if (!/^[^@\s]+@[^@\s]+$/.test(body.email)) return error(400, 'INVALID_EMAIL');
        if (users.has(body.email)) return error(400, 'EMAIL_EXISTS');
        if (String(body.password).length < 6) return error(400, 'WEAK_PASSWORD : Password should be at least 6 characters');
        const uid = `uid-${users.size + 1}`;
        users.set(body.email, { uid, password: body.password });
        return answer(200, { localId: uid, email: body.email, expiresIn: '3600', ...issue(uid) });
      }
      if (action === 'signInWithPassword') {
        const user = users.get(body.email);
        if (!user || user.password !== body.password) return error(400, 'INVALID_LOGIN_CREDENTIALS');
        return answer(200, { localId: user.uid, email: body.email, expiresIn: '3600', ...issue(user.uid) });
      }
      if (action === 'sendOobCode') return users.has(body.email) ? answer(200, { email: body.email }) : error(400, 'EMAIL_NOT_FOUND');
      if (action === 'delete') {
        const uid = idTokens.get(body.idToken);
        if (!uid) return error(400, 'INVALID_ID_TOKEN');
        for (const [email, user] of users) if (user.uid === uid) users.delete(email);
        for (const [token, owner] of refreshTokens) if (owner === uid) refreshTokens.delete(token);
        return answer(200, {});
      }
      return error(404, 'NOT_FOUND');
    }

    if (url.pathname === '/v1/token') {
      const uid = refreshTokens.get(new URLSearchParams(raw).get('refresh_token'));
      if (!uid) return error(400, 'TOKEN_EXPIRED');
      const made = issue(uid);
      return answer(200, { user_id: uid, id_token: made.idToken, refresh_token: made.refreshToken, expires_in: '3600' });
    }

    const document = url.pathname.match(/^\/v1\/projects\/[^/]+\/databases\/(?:\(default\)|%28default%29)\/documents\/users\/([^/]+)$/);
    if (document) {
      const uid = decodeURIComponent(document[1]);
      const owner = idTokens.get((request.headers.authorization ?? '').replace(/^Bearer /, ''));
      if (!owner) return error(401, 'Missing or invalid authentication.', 'UNAUTHENTICATED');
      if (owner !== uid) return error(403, 'Missing or insufficient permissions.', 'PERMISSION_DENIED');
      const current = documents.get(uid);
      const shown = (value) => ({ fields: { data: { stringValue: value.data } }, updateTime: value.updateTime });
      log(`store ${request.method}`);
      if (request.method === 'GET') return current ? answer(200, shown(current)) : error(404, 'Document not found.', 'NOT_FOUND');
      if (request.method === 'DELETE') {
        documents.delete(uid);
        return answer(200, {});
      }
      if (request.method === 'PATCH') {
        const expected = url.searchParams.get('currentDocument.updateTime');
        if (url.searchParams.get('currentDocument.exists') === 'false' && current) return error(409, 'Document already exists.', 'ALREADY_EXISTS');
        if (expected && !current) return error(404, 'No document to update.', 'NOT_FOUND');
        if (expected && expected !== current.updateTime) return error(400, 'The stored version does not match.', 'FAILED_PRECONDITION');
        const made = { data: JSON.parse(raw).fields.data.stringValue, updateTime: new Date(Date.UTC(2026, 0, 1) + ++writes).toISOString() };
        documents.set(uid, made);
        return answer(200, shown(made));
      }
    }
    error(404, 'NOT_FOUND');
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => resolve({ server, port: server.address().port, documents, users }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { port } = await startFakeAccount(Number(process.env.PORT) || 8790, (line) => console.log(line));
  console.log(`stand-in account server on http://localhost:${port}`);
}
