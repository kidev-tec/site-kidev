import { createHmac, randomUUID } from 'node:crypto';
import { validateLead } from './validate.js';

export const MAX_BODY = 8 * 1024;

const json = (status, body, headers = {}) => ({ status, json: body, headers });

// POST /api/leads — contrato SPEC §5. ctx.body já lido pelo transporte (ou erro tipado).
export function makeLeadsHandlers({ config, db, limiter, now = () => new Date() }) {
  const corsFor = (origin) => (config.allowedOrigins.includes(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : null);
  const insert = db.prepare(
    'INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)',
  );
  const ipOf = (req) => (config.trustProxy === 'cloudflare' && req.headers['cf-connecting-ip']) || req.socket.remoteAddress;

  return {
    async options({ req }) {
      const cors = corsFor(req.headers.origin);
      if (!cors) return { status: 403 };
      return {
        status: 204,
        headers: { ...cors, 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' },
      };
    },
    async post({ req }) {
      const cors = corsFor(req.headers.origin);
      if (!cors) return json(403, { error: 'forbidden origin' });
      const ctype = (req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (ctype !== 'application/json') return json(415, { error: 'unsupported media type' }, cors);
      const raw = await req.readBody(MAX_BODY);
      if (raw === null) return json(413, { error: 'payload too large' }, cors);
      const ip = ipOf(req);
      if (!limiter.hit(ip)) return json(429, { error: 'too many requests' }, { ...cors, 'retry-after': '600' });
      let body;
      try { body = JSON.parse(raw); } catch { return json(400, { error: 'invalid json' }, cors); }
      const id = randomUUID();
      if (body && typeof body === 'object' && typeof body._gotcha === 'string' && body._gotcha !== '') return json(201, { id }, cors);
      const v = validateLead(body);
      if (!v.value) return json(400, { error: 'validation', fields: v.fields }, cors);
      const ts = now().toISOString();
      const ipHash = createHmac('sha256', config.ipHashSalt).update(String(ip)).digest('hex');
      insert.run(id, v.value.nome, v.value.email, v.value.servico, v.value.mensagem, new URL(req.headers.origin).hostname, ipHash, ts, ts);
      return json(201, { id }, cors);
    },
  };
}
