import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { makeRetention, cutoff, RETENTION_MONTHS, RETENTION_STATUSES } from '../src/retention.js';

const NOW = new Date('2026-12-16T03:00:00.000Z');
function setup(clock = { t: NOW }) {
  const db = openDb(':memory:');
  const ins = db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)");
  const add = (id, status, created) => ins.run(id, 'n', `${id}@e.com`, 's', 'm', 'o', 'h', status, created);
  const ret = makeRetention({ db, now: () => clock.t });
  const ids = () => db.prepare('SELECT id FROM contact_leads ORDER BY id').all().map((r) => r.id);
  return { db, add, ret, ids, clock };
}

test('constantes do contrato: 12 meses, NEW/LOST/SPAM', () => {
  assert.equal(RETENTION_MONTHS, 12);
  assert.deepEqual(RETENTION_STATUSES, ['NEW', 'LOST', 'SPAM']);
});

test('cutoff: now - 12 meses (UTC), ISO', () => {
  assert.equal(cutoff(NOW), '2025-12-16T03:00:00.000Z');
  assert.equal(cutoff(new Date('2026-02-28T00:00:00.000Z')), '2025-02-28T00:00:00.000Z');
});

test('AC-17: apaga >12 meses com status NEW/LOST/SPAM (relógio injetado)', () => {
  const { add, ret, ids } = setup();
  add('new-old', 'NEW', '2025-12-16T02:59:59.999Z');
  add('lost-old', 'LOST', '2025-01-01T00:00:00.000Z');
  add('spam-old', 'SPAM', '2024-06-01T00:00:00.000Z');
  assert.equal(ret.run(), 3);
  assert.deepEqual(ids(), []);
});

test('AC-17: preserva status avançados mesmo velhos (CONTACTED/QUALIFIED/WON)', () => {
  const { add, ret, ids } = setup();
  for (const s of ['CONTACTED', 'QUALIFIED', 'WON']) add(`${s}-old`, s, '2020-01-01T00:00:00.000Z');
  assert.equal(ret.run(), 0);
  assert.deepEqual(ids(), ['CONTACTED-old', 'QUALIFIED-old', 'WON-old']);
});

test('AC-17: preserva leads recentes e o limite exato (== cutoff NÃO apaga)', () => {
  const { add, ret, ids } = setup();
  add('edge', 'NEW', '2025-12-16T03:00:00.000Z');
  add('recent', 'SPAM', '2026-12-01T00:00:00.000Z');
  add('just-over', 'NEW', '2025-12-16T02:59:59.999Z');
  assert.equal(ret.run(), 1);
  assert.deepEqual(ids(), ['edge', 'recent']);
});

test('AC-17: relógio injetado avança e passa a apagar o que antes era recente', () => {
  const { add, ret, ids, clock } = setup();
  add('a', 'NEW', '2026-01-01T00:00:00.000Z');
  assert.equal(ret.run(), 0);
  clock.t = new Date('2027-01-02T00:00:00.000Z');
  assert.equal(ret.run(), 1);
  assert.deepEqual(ids(), []);
});

test('run idempotente: 2ª passada apaga 0', () => {
  const { add, ret } = setup();
  add('a', 'NEW', '2020-01-01T00:00:00.000Z');
  assert.equal(ret.run(), 1);
  assert.equal(ret.run(), 0);
});

test('start/stop: diário por padrão, roda 1x no start, stop cancela e é idempotente', () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,created_at) VALUES ('a','n','e','s','m','o','h','2020-01-01T00:00:00.000Z')").run();
  const timers = []; const cleared = [];
  const ret = makeRetention({ db, now: () => NOW, setInterval: (fn, ms) => { timers.push({ fn, ms }); return 9; }, clearInterval: (h) => cleared.push(h) });
  ret.start();
  assert.equal(timers[0].ms, 24 * 3600_000);
  assert.equal(db.prepare('SELECT count(*) c FROM contact_leads').get().c, 0); // rodou no start
  timers[0].fn();
  ret.stop();
  assert.deepEqual(cleared, [9]);
  ret.stop();
  assert.deepEqual(cleared, [9]);
});

test('erro no job vai para onError e não derruba; default onError é no-op', () => {
  const db = openDb(':memory:');
  const errs = [];
  const bad = makeRetention({ db, now: () => { throw new Error('clock'); }, onError: (e) => errs.push(e.message), setInterval: () => 1, clearInterval() {} });
  assert.equal(bad.tick(), 0);
  assert.deepEqual(errs, ['clock']);
  const quiet = makeRetention({ db, now: () => { throw new Error('x'); } });
  assert.equal(quiet.tick(), 0);
});

test('defaults reais: setInterval/clearInterval do runtime', async () => {
  const db = openDb(':memory:');
  const ret = makeRetention({ db, intervalMs: 5 });
  ret.start();
  await new Promise((r) => setTimeout(r, 30));
  ret.stop();
});

test('F5 borda de calendário: 29/02/2024 → cutoff 28/02/2023 (não 01/03/2023)', () => {
  assert.equal(cutoff(new Date('2024-02-29T10:00:00.000Z')), '2023-02-28T10:00:00.000Z');
  assert.equal(cutoff(new Date('2024-03-31T00:00:00.000Z')), '2023-03-31T00:00:00.000Z');
  assert.equal(cutoff(new Date('2024-01-31T00:00:00.000Z')), '2023-01-31T00:00:00.000Z');
});

test('F5 borda: lead de 28/02/2023 é apagado em 29/02/2024 só se anterior ao cutoff', () => {
  const { add, ret, ids } = setup({ t: new Date('2024-02-29T10:00:00.000Z') });
  add('antes', 'NEW', '2023-02-28T09:59:59.999Z');
  add('limite', 'NEW', '2023-02-28T10:00:00.000Z');
  add('01-mar', 'NEW', '2023-03-01T00:00:00.000Z');
  assert.equal(ret.run(), 1);
  assert.deepEqual(ids(), ['01-mar', 'limite']);
});
