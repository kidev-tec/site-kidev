import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeRouter } from '../src/router.js';

const call = async (r, method, path, extra = {}) => {
  const res = { status: 0, headers: {}, body: '' };
  await r.handle({ method, url: path, headers: {}, ...extra }, res);
  return res;
};

test('despacha por método+path e extrai :params', async () => {
  const r = makeRouter();
  r.add('GET', '/a/:id', async (ctx) => ({ status: 200, json: { id: ctx.params.id } }));
  const res = await call(r, 'GET', '/a/42?x=1');
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(res.body), { id: '42' });
});

test('404 para rota desconhecida; 405 para método errado', async () => {
  const r = makeRouter();
  r.add('GET', '/a', async () => ({ status: 200, json: {} }));
  assert.equal((await call(r, 'GET', '/zzz')).status, 404);
  const m = await call(r, 'POST', '/a');
  assert.equal(m.status, 405);
  assert.equal(m.headers.allow, 'GET');
});

test('AC-10 handler que lança => 500 {"error":"internal error"} sem vazar', async () => {
  const errors = [];
  const r = makeRouter({ onError: (e) => errors.push(e) });
  r.add('GET', '/boom', async () => { throw new Error('SELECT secret FROM x at /srv/app.js'); });
  const res = await call(r, 'GET', '/boom');
  assert.equal(res.status, 500);
  assert.equal(res.body, '{"error":"internal error"}');
  assert.equal(errors.length, 1);
});

test('500 sem onError também funciona', async () => {
  const r = makeRouter();
  r.add('GET', '/boom', async () => { throw new Error('x'); });
  assert.equal((await call(r, 'GET', '/boom')).status, 500);
});

test('handler pode devolver headers e body de texto', async () => {
  const r = makeRouter();
  r.add('GET', '/t', async () => ({ status: 200, headers: { 'x-a': '1' }, text: 'oi' }));
  const res = await call(r, 'GET', '/t');
  assert.equal(res.headers['x-a'], '1');
  assert.equal(res.body, 'oi');
});

test('handler sem body => corpo vazio', async () => {
  const r = makeRouter();
  r.add('OPTIONS', '/e', async () => ({ status: 204 }));
  const res = await call(r, 'OPTIONS', '/e');
  assert.equal(res.status, 204);
  assert.equal(res.body, '');
});

test('percent-encoding inválido em param => 400', async () => {
  const r = makeRouter();
  r.add('GET', '/a/:id', async () => ({ status: 200, json: {} }));
  assert.equal((await call(r, 'GET', '/a/%E0%A4%A')).status, 400);
});

test('F3 routeKey: template da rota, nunca o path bruto (sem PII em log)', async () => {
  const r = makeRouter();
  r.add('GET', '/admin/leads/:id', async () => ({ status: 200, json: {} }));
  const run = async (method, url) => { const req = { method, url, headers: {} }; await r.handle(req, {}); return req.routeKey; };
  assert.equal(await run('GET', '/admin/leads/maria@x.com?q=segredo'), '/admin/leads/:id');
  assert.equal(await run('GET', '/qualquer/joao@x.com'), '<unmatched>');
  assert.equal(await run('DELETE', '/admin/leads/joao@x.com'), '<method-not-allowed>');
});
