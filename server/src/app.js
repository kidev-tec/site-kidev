import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { openDb } from './db.js';
import { makeLogger } from './log.js';
import { makeRouter } from './router.js';
import { makeRateLimiter } from './ratelimit.js';
import { makeLeadsHandlers } from './leads.js';
import { makeMailer } from './mailer.js';
import { makeWorker } from './worker.js';
import { makeRetention } from './retention.js';
import { makeSessions } from './session.js';
import { makeAuthHandlers } from './auth.js';
import { mountAdmin } from './admin.js';

// Lê o body respeitando o teto; devolve null se exceder (nunca bufferiza além do teto).
function readBody(req, max) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length']) > max) { req.resume(); return resolve(null); }
    const chunks = []; let size = 0; let over = false;
    req.on('data', (c) => { size += c.length; if (size > max) over = true; else chunks.push(c); });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function makeApp(config, { logSink, now, mailer, timers, startWorker = true } = {}) {
  const db = openDb(config.dbPath);
  const log = makeLogger(logSink);
  const limiter = makeRateLimiter({ max: 5, windowMs: 600_000 }); // ponytail: ver ratelimit.js
  const leads = makeLeadsHandlers({ config, db, limiter, now });
  const worker = makeWorker({
    db, mailer: mailer ?? makeMailer({ smtp: config.smtp, notifyTo: config.notifyTo }), now,
    onError: (e) => log.error('worker', e), ...timers,
  });
  const retention = makeRetention({ db, now, onError: (e) => log.error('retention', e), ...timers });
  let currentId = '';
  const router = makeRouter({ onError: (e) => log.error(currentId, e) });
  router.add('GET', '/health', async () => ({ status: 200, json: { ok: true } }));
  router.add('OPTIONS', '/api/leads', leads.options);
  router.add('POST', '/api/leads', leads.post);
  const sessions = makeSessions({ secret: config.sessionSecret, now });
  const auth = makeAuthHandlers({ config, db, now, sessions });
  router.add('POST', '/api/admin/login', auth.login);
  router.add('POST', '/api/admin/logout', auth.logout);
  mountAdmin({ router, db, config, now, sessions, auth });

  const server = createServer(async (req, nodeRes) => {
    const t0 = Date.now();
    const id = randomUUID();
    currentId = id;
    req.readBody = (max) => readBody(req, max);
    const res = {};
    await router.handle(req, res);
    nodeRes.writeHead(res.status, res.headers);
    nodeRes.end(res.body);
    log.request({ id, method: req.method, route: req.url.split('?')[0], status: res.status, ms: Date.now() - t0 });
  });

  return {
    db, worker, retention, authGuard: auth.guard,
    listen: (port) => new Promise((resolve) => server.listen(port, () => { if (startWorker) { worker.start(); retention.start(); } resolve(server.address().port); })),
    close: () => new Promise((resolve) => { worker.stop(); retention.stop(); server.close(() => { db.close(); resolve(); }); server.closeAllConnections(); }),
  };
}
