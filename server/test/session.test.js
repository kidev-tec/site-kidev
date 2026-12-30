import { createHmac, timingSafeEqual } from 'node:crypto';
import { makeSessions } from '../src/session.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const b64 = (s) => Buffer.from(s, 'utf8');

test('create devolve token + csrf e verify aceita', () => {
  const s = makeSessions({ secret: 'k' });
  const { token, csrf } = s.create('ezequias@kidev.tec.br');
  const v = s.verify(token);
  assert.equal(v.u, 'ezequias@kidev.tec.br');
  assert.equal(csrf, s.csrfFor(token));
});

test('verify rejeita token adulterado, malformado e tipo errado', () => {
  const s = makeSessions({ secret: 'k' });
  const { token } = s.create('u@x.com');
  const [payload] = token.split('.');
  const fake = `${payload}.${createHmac('sha256', 'outra').update(payload).digest('base64url')}`;
  assert.equal(s.verify(fake), null);
  assert.equal(s.verify('lixo'), null);
  assert.equal(s.verify(null), null);
  assert.equal(s.verify('a.b.c'), null);
});

test('payload inválido em base64/json rejeitado', () => {
  const s = makeSessions({ secret: 'k' });
  const mac = createHmac('sha256', 'k').update('###').digest('base64url');
  const payloadB64 = b64('não é json').toString('base64url');
  const sig2 = createHmac('sha256', 'k').update(payloadB64).digest('base64url');
  assert.equal(s.verify(`${payloadB64}.${sig2}`), null);
  assert.equal(s.verify(`###.${mac}`), null);
});

test('payload sem campos obrigatórios rejeitado', () => {
  const s = makeSessions({ secret: 'k' });
  const p = b64(JSON.stringify({ u: 'x' })).toString('base64url');
  const sig2 = createHmac('sha256', 'k').update(p).digest('base64url');
  assert.equal(s.verify(`${p}.${sig2}`), null);
});

test('sessão VÁLIDA pouco antes da borda do TTL ainda autentica (mutante 7h morre)', () => {
  let t = Date.parse('2026-12-16T12:00:00Z');
  const now = () => new Date(t);
  const s = makeSessions({ secret: 'k', now });
  const { token } = s.create('u@x.com');
  t += 8 * 3600_000 - 1_000; // TTL menos 1s: ainda válida
  assert.ok(s.verify(token), 'deve autenticar 1s antes da borda de 8h');
});

test('sessão expirada é rejeitada (TTL 8h)', () => {
  let t = Date.parse('2026-12-16T12:00:00Z');
  const now = () => new Date(t);
  const s = makeSessions({ secret: 'k', now });
  const { token } = s.create('u@x.com');
  t += 8 * 3600_000; // exatamente TTL → expirada
  assert.equal(s.verify(token), null);
});

test('mac com mesmo comprimento mas diferente rejeita (timing-safe path)', () => {
  const s = makeSessions({ secret: 'k' });
  const { token } = s.create('u@x.com');
  const [payload, mac] = token.split('.');
  const bad = `${payload}.${mac.slice(0, -1)}${mac.endsWith('A') ? 'B' : 'A'}`;
  assert.equal(s.verify(bad), null);
});
