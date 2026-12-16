import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, VALID } from './helpers.js';

test('AC-02: SMTP recusando => POST 201, lead gravado PENDING; SMTP volta => SENT', async () => {
  let up = false;
  const sent = [];
  const mailer = { send: async (l) => { if (!up) throw Object.assign(new Error('refused'), { code: 'ECONNREFUSED' }); sent.push(l); } };
  const s = await start({}, { mailer });
  try {
    assert.equal((await s.post(VALID)).status, 201);
    const row = () => s.db.prepare('SELECT * FROM contact_leads').get();
    assert.equal(row().email_status, 'PENDING');
    assert.equal(row().nome, VALID.nome);
    await s.app.worker.tick();
    assert.equal(row().email_status, 'PENDING');
    assert.equal(row().email_attempts, 1);
    up = true;
    s.db.prepare("UPDATE contact_leads SET email_next_at=NULL").run(); // adianta o backoff
    await s.app.worker.tick();
    assert.equal(row().email_status, 'SENT');
    assert.equal(sent.length, 1);
  } finally { await s.close(); }
});

test('worker in-process: listen inicia, close para (timers injetados)', async () => {
  const started = []; const cleared = [];
  const s = await start({}, { mailer: { send: async () => {} }, timers: { setInterval: (f, ms) => { started.push(ms); return 9; }, clearInterval: (h) => cleared.push(h) } });
  assert.deepEqual(started, [5000, 86_400_000]); // worker + retenção diária
  await s.close();
  assert.deepEqual(cleared, [9, 9]);
});

test('startWorker:false não agenda nada', async () => {
  const started = [];
  const s = await start({}, { startWorker: false, timers: { setInterval: () => started.push(1), clearInterval() {} } });
  await s.close();
  assert.deepEqual(started, []);
});

test('erro inesperado no worker é logado sem PII e não derruba o app', async () => {
  const s = await start({}, { mailer: { send: async () => {} }, startWorker: false, now: () => { throw new Error('clock a@b.com'); } });
  try {
    assert.equal(await s.app.worker.tick(), 0);
    assert.ok(s.logs.some((l) => l.includes('"id":"worker"')));
    assert.ok(!s.logs.join('').includes('a@b.com'));
  } finally { await s.close(); }
});

test('mailer default (nodemailer lazy) é construído sem tocar a rede', async () => {
  const s = await start({}, { startWorker: false });
  try { assert.equal(await s.app.worker.tick(), 0); } finally { await s.close(); }
});

test('AC-17 wiring: retenção diária roda no listen e erro dela é logado sem PII', async () => {
  const s = await start({}, { startWorker: false, now: () => { throw new Error('clock a@b.com'); } });
  try {
    assert.equal(s.app.retention.tick(), 0);
    assert.ok(s.logs.some((l) => l.includes('"id":"retention"')));
    assert.ok(!s.logs.join('').includes('a@b.com'));
  } finally { await s.close(); }
});
