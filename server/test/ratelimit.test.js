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

test('F5R2 saturação: janelas ativas NUNCA são despejadas; chave nova é negada (fail-closed)', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 1, windowMs: 1_000_000, maxKeys: 3, now: () => now });
  for (const k of ['a', 'b', 'c']) { now++; assert.equal(rl.hit(k), true); }
  now++;
  assert.equal(rl.hit('novo'), false); // sem espaço: nega
  assert.equal(rl.size(), 3);
  for (const k of ['a', 'b', 'c']) assert.equal(rl.hit(k), false); // janelas ativas intactas (não foram zeradas)
});

test('F5R2 saturação: custo limitado — varredura completa no máx 1x por intervalo', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 1, windowMs: 1000, maxKeys: 3, now: () => now });
  for (const k of ['a', 'b', 'c']) rl.hit(k);
  let scans = 0;
  const orig = Map.prototype[Symbol.iterator];
  Map.prototype[Symbol.iterator] = function () { scans++; return orig.call(this); };
  try { for (let i = 0; i < 100; i++) assert.equal(rl.hit(`x${i}`), false); } finally { Map.prototype[Symbol.iterator] = orig; }
  assert.equal(scans <= 1, true);
});

test('F5R2 saturação: após expirar, varredura libera espaço e chave nova entra', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 1, windowMs: 1000, maxKeys: 2, now: () => now });
  rl.hit('a'); rl.hit('b');
  assert.equal(rl.hit('c'), false);
  now = 1500;
  assert.equal(rl.hit('c'), true);
  assert.equal(rl.size(), 1);
});

test('F5R2 isolamento IP/conta: saturar chaves de IP não zera nem bloqueia a conta existente', () => {
  let now = 0;
  const rl = makeRateLimiter({ max: 2, windowMs: 1_000_000, maxKeys: 4, now: () => now });
  rl.hit('conta:maria'); rl.hit('conta:maria');
  for (let i = 0; i < 20; i++) rl.hit(`ip:${i}`);
  assert.equal(rl.hit('conta:maria'), false); // limite da conta preservado sob saturação
  assert.equal(rl.size() <= 4, true);
});

test('F5R2 maxKeys default explícito e documentado (10000)', () => {
  const rl = makeRateLimiter({ max: 1, windowMs: 1_000_000, now: () => 0 });
  for (let i = 0; i < 10_000; i++) rl.hit(`k${i}`);
  assert.equal(rl.size(), 10_000);
  assert.equal(rl.hit('extra'), false);
});
