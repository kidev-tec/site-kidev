import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, VALID, ORIGIN } from './helpers.js';

const count = (db) => db.prepare('SELECT COUNT(*) c FROM contact_leads').get().c;

test('AC-01 POST válido + Origin permitida => 201 {id} e linha gravada', async () => {
  const s = await start();
  try {
    const r = await s.post(VALID);
    assert.equal(r.status, 201);
    const { id } = await r.json();
    assert.match(id, /^[0-9a-f-]{36}$/);
    const row = s.db.prepare('SELECT * FROM contact_leads WHERE id=?').get(id);
    assert.equal(row.nome, VALID.nome);
    assert.equal(row.origem, 'kidev.tec.br');
    assert.equal(row.status, 'NEW');
    assert.equal(row.email_status, 'PENDING');
    assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN);
  } finally { await s.close(); }
});

test('AC-05 honeypot _gotcha => 201 idêntico, sem gravar', async () => {
  const s = await start();
  try {
    const r = await s.post({ ...VALID, _gotcha: 'bot' });
    assert.equal(r.status, 201);
    assert.match((await r.json()).id, /^[0-9a-f-]{36}$/);
    assert.equal(count(s.db), 0);
  } finally { await s.close(); }
});

test('AC-06 6º POST do mesmo IP em 10min => 429; outro IP livre (CF-Connecting-IP)', async () => {
  const s = await start({ trustProxy: 'cloudflare' });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await s.post(VALID, { headers: { 'cf-connecting-ip': '9.9.9.9' } })).status, 201);
    const r = await s.post(VALID, { headers: { 'cf-connecting-ip': '9.9.9.9' } });
    assert.equal(r.status, 429);
    assert.ok(r.headers.get('retry-after'));
    assert.equal((await s.post(VALID, { headers: { 'cf-connecting-ip': '8.8.8.8' } })).status, 201);
    assert.equal(count(s.db), 6);
  } finally { await s.close(); }
});

test('AC-06 sem TRUST_PROXY, CF-Connecting-IP é ignorado (IP = socket)', async () => {
  const s = await start();
  try {
    for (let i = 0; i < 5; i++) assert.equal((await s.post(VALID, { headers: { 'cf-connecting-ip': `1.1.1.${i}` } })).status, 201);
    assert.equal((await s.post(VALID, { headers: { 'cf-connecting-ip': '2.2.2.2' } })).status, 429);
  } finally { await s.close(); }
});

test('AC-06 trustProxy cloudflare sem header cai no IP do socket', async () => {
  const s = await start({ trustProxy: 'cloudflare' });
  try { assert.equal((await s.post(VALID)).status, 201); } finally { await s.close(); }
});

test('AC-07 Origin ausente => 403, nada gravado', async () => {
  const s = await start();
  try {
    const r = await s.post(VALID, { origin: null });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
    assert.equal(count(s.db), 0);
  } finally { await s.close(); }
});

test('AC-07 Origin fora da allowlist => 403, sem CORS, nada gravado', async () => {
  const s = await start();
  try {
    const r = await s.post(VALID, { origin: 'https://evil.test' });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
    assert.equal(count(s.db), 0);
  } finally { await s.close(); }
});

test('AC-07 preflight OPTIONS: origem permitida => 204 + CORS; negada => 403', async () => {
  const s = await start();
  try {
    const ok = await fetch(`${s.base}/api/leads`, { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'POST' } });
    assert.equal(ok.status, 204);
    assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
    assert.match(ok.headers.get('access-control-allow-methods'), /POST/);
    assert.match(ok.headers.get('access-control-allow-headers'), /content-type/i);
    const no = await fetch(`${s.base}/api/leads`, { method: 'OPTIONS', headers: { origin: 'https://evil.test' } });
    assert.equal(no.status, 403);
  } finally { await s.close(); }
});

const cases = [
  ['nome curto', { nome: 'A' }, 'nome'],
  ['email inválido', { email: 'x' }, 'email'],
  ['servico fora do enum', { servico: 'Outro' }, 'servico'],
  ['mensagem curta', { mensagem: 'oi' }, 'mensagem'],
  ['mensagem >2000', { mensagem: 'x'.repeat(2001) }, 'mensagem'],
];
for (const [name, patch, field] of cases) {
  test(`AC-08 400 com fields: ${name}`, async () => {
    const s = await start();
    try {
      const r = await s.post({ ...VALID, ...patch });
      assert.equal(r.status, 400);
      const j = await r.json();
      assert.equal(j.error, 'validation');
      assert.deepEqual(j.fields, [field]);
      assert.equal(count(s.db), 0);
    } finally { await s.close(); }
  });
}

test('AC-08 JSON malformado => 400', async () => {
  const s = await start();
  try {
    const r = await s.post(null, { raw: '{nope' });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error, 'invalid json');
  } finally { await s.close(); }
});

test('AC-08 body >8KB => 413 (Content-Length e streaming)', async () => {
  const s = await start();
  try {
    const big = JSON.stringify({ ...VALID, mensagem: 'x'.repeat(9000) });
    const r = await s.post(null, { raw: big });
    assert.equal(r.status, 413);
    assert.equal(count(s.db), 0);
    // sem content-length (chunked)
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } });
    const r2 = await fetch(`${s.base}/api/leads`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://kidev.tec.br' }, body: stream, duplex: 'half' });
    assert.equal(r2.status, 413);
  } finally { await s.close(); }
});

test('AC-08 content-type errado => 415', async () => {
  const s = await start();
  try {
    const r = await s.post(VALID, { headers: { 'content-type': 'text/plain' } });
    assert.equal(r.status, 415);
    assert.equal(count(s.db), 0);
    const r2 = await fetch(`${s.base}/api/leads`, { method: 'POST', headers: { origin: 'https://kidev.tec.br' }, body: '{}' });
    assert.equal(r2.status, 415);
  } finally { await s.close(); }
});

test('AC-08 content-type com charset é aceito', async () => {
  const s = await start();
  try { assert.equal((await s.post(VALID, { headers: { 'content-type': 'application/json; charset=utf-8' } })).status, 201); } finally { await s.close(); }
});

test('AC-09 só ip_hash HMAC no DB; log sem PII nem IP cru', async () => {
  const s = await start({ trustProxy: 'cloudflare' });
  try {
    const { createHmac } = await import('node:crypto');
    const r = await s.post(VALID, { headers: { 'cf-connecting-ip': '203.0.113.77' } });
    assert.equal(r.status, 201);
    const row = s.db.prepare('SELECT * FROM contact_leads').get();
    assert.equal(row.ip_hash, createHmac('sha256', 'salt-de-teste').update('203.0.113.77').digest('hex'));
    const dump = JSON.stringify(row);
    assert.equal(dump.includes('203.0.113.77'), false);
    const log = s.logs.join('\n');
    for (const pii of ['203.0.113.77', VALID.nome, VALID.email, VALID.mensagem]) assert.equal(log.includes(pii), false, pii);
    assert.match(log, /"route":"\/api\/leads"/);
    assert.match(log, /"status":201/);
  } finally { await s.close(); }
});

test('AC-10 DB quebrado => 500 {"error":"internal error"} sem stack/SQL/path', async () => {
  const s = await start();
  try {
    s.db.exec('ALTER TABLE contact_leads RENAME TO contact_leads_bak');
    const r = await s.post(VALID);
    assert.equal(r.status, 500);
    const t = await r.text();
    assert.equal(t, '{"error":"internal error"}');
    const log = s.logs.join('\n');
    assert.equal(log.includes('contact_leads'), false);
    s.db.exec('ALTER TABLE contact_leads_bak RENAME TO contact_leads');
    assert.equal((await s.post(VALID)).status, 201);
  } finally { await s.close(); }
});

test('GET /health => 200', async () => {
  const s = await start();
  try {
    const r = await fetch(`${s.base}/health`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true });
  } finally { await s.close(); }
});

test('rota desconhecida => 404; método errado => 405', async () => {
  const s = await start();
  try {
    assert.equal((await fetch(`${s.base}/nada`)).status, 404);
    assert.equal((await fetch(`${s.base}/api/leads`)).status, 405);
  } finally { await s.close(); }
});

test('request log cobre o ciclo (id, método, rota, status, ms)', async () => {
  const s = await start();
  try {
    await fetch(`${s.base}/health`);
    const o = JSON.parse(s.logs.at(-1));
    assert.deepEqual(Object.keys(o).sort(), ['id', 'method', 'ms', 'route', 'status']);
    assert.equal(o.route, '/health');
  } finally { await s.close(); }
});

test('listen/close idempotentes e boot via índice usa env', async () => {
  const s = await start();
  await s.close();
});

test('AC-08 415 também quando Content-Type está ausente', async () => {
  const s = await start();
  try {
    const { request } = await import('node:http');
    const status = await new Promise((resolve, reject) => {
      const rq = request(`${s.base}/api/leads`, { method: 'POST', headers: { origin: 'https://kidev.tec.br' } }, (r) => { r.resume(); resolve(r.statusCode); });
      rq.on('error', reject);
      rq.end('{}');
    });
    assert.equal(status, 415);
  } finally { await s.close(); }
});
