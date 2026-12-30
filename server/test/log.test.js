import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLogger } from '../src/log.js';

test('AC-09 log emite só requestId, método, rota, status, ms', () => {
  const lines = [];
  const log = makeLogger((l) => lines.push(l));
  log.request({ id: 'r1', method: 'POST', route: '/api/leads', status: 201, ms: 3, nome: 'Maria', email: 'm@x.com', ip: '1.2.3.4' });
  assert.deepEqual(JSON.parse(lines[0]), { id: 'r1', method: 'POST', route: '/api/leads', status: 201, ms: 3 });
});

test('AC-10 log.error registra só id e mensagem curta, sem stack', () => {
  const lines = [];
  const log = makeLogger((l) => lines.push(l));
  log.error('r2', new Error('boom'));
  const o = JSON.parse(lines[0]);
  assert.equal(o.id, 'r2');
  assert.equal(o.error, 'Error');
  assert.equal(lines[0].includes('boom'), false);
  assert.equal(lines[0].includes('at '), false);
});

test('sink default é stdout', () => {
  const orig = process.stdout.write;
  let out = '';
  process.stdout.write = (s) => { out += s; return true; };
  try { makeLogger().request({ id: 'r', method: 'GET', route: '/health', status: 200, ms: 1 }); } finally { process.stdout.write = orig; }
  assert.match(out, /"route":"\/health"/);
});

test('log.error com valor não-Error cai em "Error"', () => {
  const lines = [];
  makeLogger((l) => lines.push(l)).error('r3', null);
  assert.equal(JSON.parse(lines[0]).error, 'Error');
  makeLogger((l) => lines.push(l)).error('r4', {});
  assert.equal(JSON.parse(lines[1]).error, 'Error');
});
