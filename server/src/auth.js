import { makeRateLimiter } from './ratelimit.js';
import { makeSessions } from './session.js';
import { verifyPassword, hashPassword } from './password.js';

// Auth admin: login scrypt + sessão HMAC + CSRF + revogação server-side (addendum v1.1.0 §A).
// ponytail: ADMIN_USERS no env, sem gerenciamento de usuários; upgrade = tabela de usuários.
export const MAX_BODY = 8 * 1024;
export const LOGIN_WINDOW_MS = 15 * 60_000;
export const SESSION_TTL_MS = 8 * 3600_000;
// Hash de descarte p/ equalizar o trabalho de scrypt quando a conta não existe (sem enumeration por tempo).
const DUMMY_HASH = hashPassword('dummy-nao-e-credencial');

const COOKIE = (token) => `session=${token}; Path=/; Max-Age=${SESSION_TTL_MS / 1000}; HttpOnly; Secure; SameSite=Strict`;
const CLEAR_COOKIE = 'session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict';
const NO_STORE = { 'cache-control': 'no-store' };
const json = (status, body, headers = {}) => ({ status, json: body, headers: { ...NO_STORE, ...headers } });

const cookieOf = (req, name) => {
  const raw = req.headers.cookie;
  if (typeof raw !== 'string') return null;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
};

export function makeAuthHandlers({ config, db, now = () => new Date(), sessions = makeSessions({ secret: config.sessionSecret, now }) }) {
  const revSet = db.prepare('INSERT INTO session_revs (user, revoked_at) VALUES (?, ?) ON CONFLICT(user) DO UPDATE SET revoked_at = excluded.revoked_at');
  const revOf = db.prepare('SELECT revoked_at FROM session_revs WHERE user = ?');
  const limiter = makeRateLimiter({ max: 5, windowMs: LOGIN_WINDOW_MS, now: () => Date.parse(now()) });
  const ipOf = (req) => (config.trustProxy === 'cloudflare' && req.headers['cf-connecting-ip']) || req.socket.remoteAddress;

  let users = {};
  try { users = JSON.parse(config.adminUsers); } catch { users = {}; } // falha fechada: sem usuários válidos

  const valid = (token) => {
    const s = sessions.verify(token);
    if (!s) return null;
    // Sessão presa à credencial vigente: conta removida ou hash trocado (reinício com env novo) invalida.
    const stored = typeof users[s.u] === 'string' ? users[s.u] : null;
    if (stored === null || s.c !== sessions.fingerprint(stored)) return null;
    const row = revOf.get(s.u);
    if (row && Date.parse(s.iat) <= Date.parse(row.revoked_at)) return null;
    return s;
  };

  // Guard para rotas administrativas (usado pelo FORM-2d): 401 sem sessão; 403 sem CSRF/Origin em mutações.
  const guard = (handler) => async (ctx) => {
    const token = cookieOf(ctx.req, 'session');
    const session = valid(token);
    if (!session) return json(401, { error: 'unauthorized' });
    const method = ctx.req.method;
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const origin = ctx.req.headers.origin;
      if (!origin || !config.adminOrigins.includes(origin)) return json(403, { error: 'forbidden origin' });
      if (ctx.req.headers['x-csrf-token'] !== sessions.csrfFor(token)) return json(403, { error: 'csrf' });
    }
    return handler({ ...ctx, session });
  };

  return {
    guard,
    async login({ req }) {
      const ip = ipOf(req);
      const raw = await req.readBody(MAX_BODY);
      if (raw === null) return json(413, { error: 'payload too large' });
      let body;
      try { body = JSON.parse(raw); } catch { return json(400, { error: 'invalid json' }); }
      const email = typeof body?.email === 'string' ? body.email : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!email || !password) return json(400, { error: 'validation' });
      if (!limiter.hit(`ip:${ip}`) || !limiter.hit(`acct:${email}`)) return json(429, { error: 'too many requests' }, { 'retry-after': '900' });
      const stored = typeof users[email] === 'string' ? users[email] : null;
      const ok = verifyPassword(stored ?? DUMMY_HASH, password) && stored !== null;
      if (!ok) return json(401, { error: 'invalid credentials' });
      const { token, csrf } = sessions.create(email, sessions.fingerprint(stored));
      return json(200, { csrf }, { 'set-cookie': COOKIE(token) });
    },
    logout: guard(async ({ session }) => {
      revSet.run(session.u, now().toISOString());
      return { status: 204, headers: { ...NO_STORE, 'set-cookie': CLEAR_COOKIE } };
    }),
    valid,
  };
}
