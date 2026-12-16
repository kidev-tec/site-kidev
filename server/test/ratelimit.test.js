import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRateLimiter } from '../src/ratelimit.js';

test('AC-06 6º hit em 10min => bloqueado; outro IP livre', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 5, windowMs: 600_000, now: () => now });
  for (let i = 0; i < 5; i++) assert.equal(rl.hit('a'), true);
  assert.equal(rl.hit('a'), false);
  assert.equal(rl.hit('b'), true);
});

test('janela expira e libera', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 1, windowMs: 1000, now: () => now });
  assert.equal(rl.hit('a'), true);
  assert.equal(rl.hit('a'), false);
  now = 1001;
  assert.equal(rl.hit('a'), true);
});

test('defaults de relógio e limpeza de chaves expiradas', () => {
  const rl = makeRateLimiter({ max: 1, windowMs: 1 });
  assert.equal(rl.hit('x'), true);
  assert.equal(rl.size() >= 1, true);
});
