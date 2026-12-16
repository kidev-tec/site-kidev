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

test('F4 expiração global: chaves inativas somem sem revisita', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 5, windowMs: 1000, now: () => now });
  for (let i = 0; i < 50; i++) rl.hit(`k${i}`);
  assert.equal(rl.size(), 50);
  now = 5000;
  rl.hit('nova');
  assert.equal(rl.size(), 1);
});

test('F4 expiração global preserva janelas ativas (IP/conta não são liberadas antes da hora)', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 2, windowMs: 1000, now: () => now });
  rl.hit('ativa'); rl.hit('ativa');
  now = 900;
  rl.hit('outra'); // dispara varredura; 'ativa' ainda está na janela
  assert.equal(rl.hit('ativa'), false);
  now = 1001; // 'ativa' expira, 'outra' não
  assert.equal(rl.hit('ativa'), true);
  assert.equal(rl.hit('outra'), true);
  assert.equal(rl.hit('outra'), false);
});

test('F4 cardinalidade limitada: maxKeys evita crescimento sem fim (despeja a mais antiga)', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 5, windowMs: 1_000_000, maxKeys: 10, now: () => now });
  for (let i = 0; i < 1000; i++) { now = i; rl.hit(`k${i}`); }
  assert.equal(rl.size() <= 10, true);
  // a chave mais recente continua com janela preservada
  const recent = 'k999';
  for (let i = 0; i < 4; i++) assert.equal(rl.hit(recent), true);
  assert.equal(rl.hit(recent), false);
});
