import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { main } from '../src/main.js';

const full = {
  PORT: '0', DB_PATH: ':memory:', ALLOWED_ORIGINS: 'https://kidev.tec.br', SMTP_HOST: 'h', SMTP_PORT: '587',
  SMTP_USER: 'u', SMTP_PASS: 'p', SMTP_FROM: 'f@x.y', LEADS_NOTIFY_TO: 't@x.y', ADMIN_USERS: '{}', SESSION_SECRET: 's', IP_HASH_SALT: 'h',
};

test('main sobe, loga porta e responde /health', async () => {
  const lines = [];
  const app = await main(full, (l) => lines.push(l));
  try {
    const { port } = JSON.parse(lines[0]);
    assert.ok(port > 0);
    assert.equal((await fetch(`http://127.0.0.1:${port}/health`)).status, 200);
  } finally { await app.close(); }
});

test('main com out default escreve em stdout', async () => {
  const orig = process.stdout.write;
  let buf = '';
  process.stdout.write = (s) => { buf += s; return true; };
  let app;
  try { app = await main(full); } finally { process.stdout.write = orig; }
  await app.close();
  assert.match(buf, /"event":"listening"/);
});

test('AC-19 main sem env rejeita com NOMES e sem valores', async () => {
  await assert.rejects(() => main({ SMTP_PASS: 'valor-secreto-xyz' }), (e) => /DB_PATH/.test(e.message) && !e.message.includes('valor-secreto-xyz'));
});

test('AC-19 entry index.js sem env sai != 0 (processo real)', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../src/index.js', import.meta.url))], { env: { PATH: process.env.PATH, SMTP_PASS: 'valor-secreto-xyz' }, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /missing env/);
  assert.equal(r.stderr.includes('valor-secreto-xyz'), false);
});
