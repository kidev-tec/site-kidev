import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, ADMIN_ORIGIN } from './helpers.js';
import { hashPassword } from '../src/password.js';

const EMAIL = 'ezequias@kidev.tec.br';

test('integração: login/logout via HTTP com cookie e revogação', async () => {
  const adminUsers = JSON.stringify({ [EMAIL]: hashPassword('senhaforte-1') });
  const { base, app, close } = await start({ adminUsers });

  const bad = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: 'errada' }) });
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get('cache-control'), 'no-store');

  const res = await fetch(`${base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: 'senhaforte-1' }) });
  assert.equal(res.status, 200);
  const csrf = (await res.json()).csrf;
  const cookie = res.headers.get('set-cookie').split(';')[0];
  assert.match(cookie, /^session=/);

  // logout sem csrf → 403; com csrf+origin → 204 e cookie limpo
  const lo1 = await fetch(`${base}/api/admin/logout`, { method: 'POST', headers: { cookie, origin: ADMIN_ORIGIN } });
  assert.equal(lo1.status, 403);
  const lo2 = await fetch(`${base}/api/admin/logout`, { method: 'POST', headers: { cookie, origin: ADMIN_ORIGIN, 'x-csrf-token': csrf } });
  assert.equal(lo2.status, 204);

  // rota guardada de exemplo via authGuard exposto pelo app
  const routerLike = { req: { method: 'GET', url: '/x', headers: { cookie }, socket: { remoteAddress: '127.0.0.1' } } };
  // app.authGuard recebe {req,params}; devolve 401 porque a sessão foi revogada
  const out = await app.authGuard(async () => ({ status: 200, json: {} }))(routerLike);
  assert.equal(out.status, 401);

  await close();
});
