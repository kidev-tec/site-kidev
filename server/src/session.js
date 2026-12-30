import { createHmac, timingSafeEqual } from 'node:crypto';

// Sessão stateless HMAC + iat; revogação server-side fica em auth.js (tabela session_revs).
// ponytail: 1 servidor; upgrade = sessões persistidas se escalar horizontalmente.
const b64u = (bufOrStr) => Buffer.from(bufOrStr, 'utf8').toString('base64url');
const hmacOf = (secret, data) => createHmac('sha256', secret).update(data).digest('base64url');

function safeEqual(a, b) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function makeSessions({ secret, now = () => new Date(), ttlMs = 8 * 3600_000 }) {
  const sig = (data) => hmacOf(secret, data);
  return {
    // cred = impressão digital da credencial vigente (auth.js a calcula); troca de senha/remoção invalida a sessão.
    create(user, cred = '') {
      const iat = now().toISOString();
      const payload = b64u(JSON.stringify({ u: user, iat, c: cred }));
      const token = `${payload}.${sig(payload)}`;
      return { token, csrf: sig(`csrf|${token}`) };
    },
    verify(token) {
      if (typeof token !== 'string') return null;
      const i = token.lastIndexOf('.');
      if (i < 1) return null;
      const payload = token.slice(0, i);
      const mac = token.slice(i + 1);
      if (!mac || !safeEqual(sig(payload), mac)) return null;
      let obj;
      try { obj = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
      if (!obj || typeof obj.u !== 'string' || typeof obj.iat !== 'string') return null;
      if (Date.parse(now()) - Date.parse(obj.iat) >= ttlMs) return null;
      return obj;
    },
    csrfFor: (token) => sig(`csrf|${token}`),
    fingerprint: (stored) => sig(`cred|${stored}`),
  };
}
