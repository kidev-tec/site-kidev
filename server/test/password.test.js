import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword } from '../src/password.js';

test('hash/verify roundtrip', () => {
  const h = hashPassword('correta');
  assert.match(h, /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(verifyPassword(h, 'correta'), true);
  assert.equal(verifyPassword(h, 'errada'), false);
});

test('formato inválido rejeita fechado', () => {
  assert.equal(verifyPassword('md5:aa:bb', 'x'), false);
  assert.equal(verifyPassword('scrypt:zz', 'x'), false);
  assert.equal(verifyPassword('scrypt::abcd', 'x'), false);
  assert.equal(verifyPassword('scrypt:abcd:', 'x'), false);
});
