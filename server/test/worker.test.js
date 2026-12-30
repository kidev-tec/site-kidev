import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { makeWorker, backoffMs, MAX_ATTEMPTS, sanitizeError } from '../src/worker.js';

const T0 = new Date('2026-12-15T12:00:00.000Z');
function setup(send, clock = { t: T0 }) {
  const db = openDb(':memory:');
  const ins = db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES (?,?,?,?,?,?,?)");
  const add = (id) => ins.run(id, 'Maria', `${id}@e.com`, 'svc', 'msg', 'kidev.tec.br', 'h');
  const worker = makeWorker({ db, mailer: { send }, now: () => clock.t });
  const row = (id) => db.prepare('SELECT * FROM contact_leads WHERE id=?').get(id);
  return { db, add, worker, row, clock };
}

test('backoffMs: exponencial 30s*2^(n-1), teto 6h', () => {
  assert.equal(backoffMs(1), 30_000);
  assert.equal(backoffMs(2), 60_000);
  assert.equal(backoffMs(3), 120_000);
  assert.equal(backoffMs(20), 6 * 3600_000);
  assert.equal(MAX_ATTEMPTS, 8);
});

test('AC-03: sucesso => SENT, attempts+1, erro limpo', async () => {
  const sent = [];
  const { add, worker, row } = setup(async (l) => sent.push(l));
  add('a');
  assert.equal(await worker.tick(), 1);
  assert.equal(row('a').email_status, 'SENT');
  assert.equal(row('a').email_attempts, 1);
  assert.equal(row('a').email_last_error, null);
  assert.equal(sent[0].email, 'a@e.com');
  assert.equal(await worker.tick(), 0); // SENT não reenvia
});

test('AC-02/04: SMTP recusa => lead intacto PENDING, attempts+1, backoff, erro sem PII', async () => {
  const { add, worker, row, clock } = setup(async () => { throw Object.assign(new Error('550 rejected a@e.com for Maria'), { code: 'EENVELOPE' }); });
  add('a');
  await worker.tick();
  const r = row('a');
  assert.equal(r.email_status, 'PENDING');
  assert.equal(r.email_attempts, 1);
  assert.equal(r.email_next_at, new Date(T0.getTime() + 30_000).toISOString());
  assert.equal(r.email_last_error, 'EENVELOPE');
  assert.ok(!/@|Maria/.test(r.email_last_error));
  assert.deepEqual([r.nome, r.email, r.servico, r.mensagem, r.status], ['Maria', 'a@e.com', 'svc', 'msg', 'NEW']);
  // antes do next_at: não tenta
  clock.t = new Date(T0.getTime() + 29_999);
  assert.equal(await worker.tick(), 0);
  assert.equal(row('a').email_attempts, 1);
  // no next_at: tenta, dobra o backoff
  clock.t = new Date(T0.getTime() + 30_000);
  assert.equal(await worker.tick(), 1);
  assert.equal(row('a').email_attempts, 2);
  assert.equal(row('a').email_next_at, new Date(clock.t.getTime() + 60_000).toISOString());
});

test('AC-04: 8ª falha => FAILED, lead intacto, não tenta mais', async () => {
  let calls = 0;
  const { add, worker, row, clock } = setup(async () => { calls++; throw new Error('x'); });
  add('a');
  for (let i = 0; i < 8; i++) { await worker.tick(); clock.t = new Date(clock.t.getTime() + 7 * 3600_000); }
  const r = row('a');
  assert.equal(r.email_status, 'FAILED');
  assert.equal(r.email_attempts, 8);
  assert.equal(r.email_next_at, null);
  assert.equal(r.email_last_error, 'SEND_FAILED');
  assert.equal(r.mensagem, 'msg');
  assert.equal(await worker.tick(), 0);
  assert.equal(calls, 8);
});

test('7 falhas ainda PENDING (limite exato)', async () => {
  const { add, worker, row, clock } = setup(async () => { throw new Error('x'); });
  add('a');
  for (let i = 0; i < 7; i++) { await worker.tick(); clock.t = new Date(clock.t.getTime() + 7 * 3600_000); }
  assert.equal(row('a').email_status, 'PENDING');
  assert.equal(row('a').email_attempts, 7);
});

test('falha de um lead não impede os demais; processa em ordem de criação', async () => {
  const order = [];
  const { add, worker, row } = setup(async (l) => { order.push(l.id); if (l.id === 'a') throw new Error('x'); });
  add('a'); add('b');
  assert.equal(await worker.tick(), 2);
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(row('a').email_status, 'PENDING');
  assert.equal(row('b').email_status, 'SENT');
});

test('sanitizeError: só code alfanumérico, senão SEND_FAILED', () => {
  assert.equal(sanitizeError({ code: 'ETIMEDOUT' }), 'ETIMEDOUT');
  assert.equal(sanitizeError({ code: 'a b@c' }), 'SEND_FAILED');
  assert.equal(sanitizeError({ code: 42 }), 'SEND_FAILED');
  assert.equal(sanitizeError(new Error('pii@x.com')), 'SEND_FAILED');
  assert.equal(sanitizeError(null), 'SEND_FAILED');
});

test('start/stop: intervalo injetado dispara tick; stop cancela; tick reentrante é ignorado', async () => {
  const timers = [];
  let release;
  const gate = new Promise((r) => { release = r; });
  const db = openDb(':memory:');
  db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES ('a','n','e@e.com','s','m','o','h')").run();
  let sends = 0;
  const cleared = [];
  const worker = makeWorker({
    db, mailer: { send: async () => { sends++; await gate; } }, now: () => T0,
    setInterval: (fn, ms) => { timers.push({ fn, ms }); return 7; }, clearInterval: (h) => cleared.push(h),
  });
  worker.start();
  assert.equal(timers[0].ms, 5000);
  const p1 = timers[0].fn();
  const p2 = timers[0].fn(); // reentrante: ignorado
  assert.equal(await p2, 0);
  release();
  assert.equal(await p1, 1);
  assert.equal(sends, 1);
  worker.stop();
  assert.deepEqual(cleared, [7]);
  worker.stop(); // idempotente
  assert.deepEqual(cleared, [7]);
});

test('tick engole erro inesperado de DB? não: propaga via start (log) sem derrubar', async () => {
  const db = openDb(':memory:');
  const errs = [];
  let fn;
  const worker = makeWorker({ db, mailer: { send: async () => {} }, now: () => { throw new Error('clock'); }, setInterval: (f) => { fn = f; return 1; }, clearInterval() {}, onError: (e) => errs.push(e.message) });
  worker.start();
  assert.equal(await fn(), 0);
  assert.deepEqual(errs, ['clock']);
});

test('defaults reais: relógio, setInterval/clearInterval e onError no-op', async () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES ('a','n','e@e.com','s','m','o','h')").run();
  const sent = [];
  const worker = makeWorker({ db, mailer: { send: async (l) => sent.push(l.id) }, intervalMs: 5 });
  worker.start();
  await new Promise((r) => setTimeout(r, 60));
  worker.stop();
  assert.deepEqual(sent, ['a']);
  assert.equal(db.prepare('SELECT email_status s FROM contact_leads').get().s, 'SENT');
  // onError default: erro inesperado não propaga
  const bad = makeWorker({ db, mailer: { send: async () => {} }, now: () => { throw new Error('x'); } });
  assert.equal(await bad.tick(), 0);
});
