import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadEnv, REQUIRED } from '../src/env.js';

const full = {
  PORT: '8080', DB_PATH: ':memory:', ALLOWED_ORIGINS: 'https://a.test, https://b.test',
  TRUST_PROXY: 'cloudflare', SMTP_HOST: 'h', SMTP_PORT: '587', SMTP_USER: 'u', SMTP_PASS: 'p',
  SMTP_FROM: 'noreply@kidev.tec.br', LEADS_NOTIFY_TO: 'x@kidev.tec.br',
  ADMIN_USERS: '{}', SESSION_SECRET: 's', IP_HASH_SALT: 'salt',
};

test('AC-19 env completa vira config tipada', () => {
  const c = loadEnv(full);
  assert.equal(c.port, 8080);
  assert.deepEqual(c.allowedOrigins, ['https://a.test', 'https://b.test']);
  assert.equal(c.trustProxy, 'cloudflare');
  assert.equal(c.ipHashSalt, 'salt');
  assert.equal(c.dbPath, ':memory:');
});

test('AC-19 PORT e TRUST_PROXY têm default', () => {
  const { PORT, TRUST_PROXY, ...rest } = full;
  const c = loadEnv(rest);
  assert.equal(c.port, 3000);
  assert.equal(c.trustProxy, '');
});

test('AC-19 env ausente falha listando NOMES, nunca valores', () => {
  const env = { ...full, IP_HASH_SALT: '', DB_PATH: undefined, SMTP_PASS: 'segredo-super-secreto' };
  delete env.SESSION_SECRET;
  assert.throws(() => loadEnv(env), (e) => {
    assert.match(e.message, /IP_HASH_SALT/);
    assert.match(e.message, /DB_PATH/);
    assert.match(e.message, /SESSION_SECRET/);
    assert.doesNotMatch(e.message, /segredo-super-secreto/);
    assert.doesNotMatch(e.message, /SMTP_PASS/);
    return true;
  });
});

test('AC-19 PORT inválida falha', () => {
  assert.throws(() => loadEnv({ ...full, PORT: 'abc' }), /PORT/);
});

test('REQUIRED não inclui PORT/TRUST_PROXY', () => {
  assert.ok(!REQUIRED.includes('PORT') && !REQUIRED.includes('TRUST_PROXY'));
  assert.equal(REQUIRED.length, 11);
});

test('F1 ADMIN_ORIGINS: opcional, separada de ALLOWED_ORIGINS; default = host admin da SPEC D10', () => {
  assert.deepEqual(loadEnv(full).adminOrigins, ['https://admin.kidev.tec.br']);
  const c = loadEnv({ ...full, ADMIN_ORIGINS: 'https://painel.test, https://admin.test' });
  assert.deepEqual(c.adminOrigins, ['https://painel.test', 'https://admin.test']);
  assert.deepEqual(c.allowedOrigins, ['https://a.test', 'https://b.test']);
});
