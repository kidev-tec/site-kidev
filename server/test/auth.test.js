import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { makeAuthHandlers } from '../src/auth.js';
import { hashPassword } from '../src/password.js';

const EMAIL = 'ezequias@kidev.tec.br';
const PASS = 'senhaforte-1';

const setup = (adminUsers, extra = {}) => {
  const db = openDb(':memory:');
  const config = {
    allowedOrigins: ['https://kidev.tec.br'], adminOrigins: ['https://admin.kidev.tec.br'], trustProxy: '', adminUsers,
    sessionSecret: 'segredo-de-teste',
  };
  const auth = makeAuthHandlers({ config, db, ...extra });
  return { db, auth, config };
};

const req = (over = {}) => ({
  method: over.method ?? 'POST',
  url: over.url ?? '/api/admin/login',
  headers: over.headers ?? {},
  socket: { remoteAddress: over.ip ?? '127.0.0.1' },
  readBody: async () => ('raw' in over ? over.raw : over.body !== undefined ? JSON.stringify(over.body) : null),
});

const adminUsers = () => JSON.stringify({ [EMAIL]: hashPassword(PASS) });

test('login ok: 200, cookie HttpOnly Secure SameSite=Strict, csrf, no-store', async () => {
  const { db, auth } = setup(adminUsers());
  const out = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  assert.equal(out.status, 200);
  assert.equal(out.json.csrf.length > 20, true);
  assert.match(out.headers['set-cookie'], /HttpOnly/);
  assert.match(out.headers['set-cookie'], /Secure/);
  assert.match(out.headers['set-cookie'], /SameSite=Strict/);
  assert.match(out.headers['set-cookie'], /^session=/);
  assert.equal(out.headers['cache-control'], 'no-store');
  db.close();
});

test('senha errada e usuário desconhecido dão a mesma resposta genérica', async () => {
  const { db, auth } = setup(adminUsers());
  const a = await auth.login({ req: req({ body: { email: EMAIL, password: 'errada' } }) });
  const b = await auth.login({ req: req({ body: { email: 'outro@kidev.tec.br', password: PASS } }) });
  assert.equal(a.status, 401);
  assert.deepEqual(a.json, { error: 'invalid credentials' });
  assert.deepEqual(b.json, a.json);
  db.close();
});

test('login: body grande 413, json inválido 400, campos ausentes 400', async () => {
  const { db, auth } = setup(adminUsers());
  assert.equal((await auth.login({ req: req({}) })).status, 413);
  assert.equal((await auth.login({ req: req({ raw: '{' }) })).status, 400);
  assert.equal((await auth.login({ req: req({ body: { email: EMAIL } }) })).status, 400);
  assert.equal((await auth.login({ req: req({ body: { password: PASS } }) })).status, 400);
  assert.equal((await auth.login({ req: req({ body: null, raw: 'null' }) })).status, 400);
  db.close();
});

test('rate limit por IP: 6ª tentativa do mesmo IP → 429', async () => {
  const { db, auth } = setup(adminUsers());
  for (let i = 0; i < 5; i++) await auth.login({ req: req({ body: { email: EMAIL, password: 'x' } }) });
  const out = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  assert.equal(out.status, 429);
  assert.equal(out.headers['retry-after'], '900');
  db.close();
});

test('rate limit por conta: 6ª tentativa da mesma conta (IPs diferentes) → 429', async () => {
  const { db, auth } = setup(adminUsers());
  for (let i = 0; i < 5; i++) await auth.login({ req: req({ body: { email: EMAIL, password: 'x' }, ip: `10.0.0.${i}` }) });
  const out = await auth.login({ req: req({ body: { email: EMAIL, password: PASS }, ip: '10.0.1.1' }) });
  assert.equal(out.status, 429);
  db.close();
});

test('trustProxy=cloudflare usa cf-connecting-ip no rate limit', async () => {
  const { db, config } = setup(adminUsers());
  const auth = makeAuthHandlers({ config: { ...config, trustProxy: 'cloudflare' }, db });
  const mk = (ip) => req({ body: { email: EMAIL, password: 'x' }, headers: { 'cf-connecting-ip': ip }, ip: '9.9.9.9' });
  for (let i = 0; i < 5; i++) await auth.login({ req: mk('1.1.1.1') });
  assert.equal((await auth.login({ req: mk('1.1.1.1') })).status, 429);
  db.close();
});

test('ADMIN_USERS inválido: falha fechada, login 401', async () => {
  const { db, auth } = setup('não-json');
  const out = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  assert.equal(out.status, 401);
  db.close();
});

test('logout revoga a sessão server-side e limpa o cookie', async () => {
  const { db, auth } = setup(adminUsers());
  const login = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  const token = login.headers['set-cookie'].split(';')[0].replace('session=', '');
  const csrf = login.json.csrf;

  const call = (headers) => auth.logout({ req: req({ method: 'POST', url: '/api/admin/logout', headers }) });
  assert.equal((await call({})).status, 401); // sem cookie
  assert.equal((await call({ cookie: `session=token-falso.${'a'.repeat(43)}` })).status, 401); // token inválido
  assert.equal((await call({ cookie: `session=${token}` })).status, 403); // sem origin
  assert.equal((await call({ cookie: `session=${token}`, origin: 'https://evil.com' })).status, 403); // origin não permitida
  assert.equal((await call({ cookie: `session=${token}`, origin: 'https://admin.kidev.tec.br', 'x-csrf-token': 'errado' })).status, 403); // csrf errado

  const out = await call({ cookie: `session=${token}`, origin: 'https://admin.kidev.tec.br', 'x-csrf-token': csrf });
  assert.equal(out.status, 204);
  assert.match(out.headers['set-cookie'], /Max-Age=0/);

  // addendum §A: token roubado após logout não autentica mais
  assert.equal(auth.valid(token), null);
  db.close();
});

test('revogação na borda: iat == revoked_at também revoga (mutante <= → < morre)', async () => {
  // Relógio CONGELADO: login e logout no MESMO instante => iat == revoked_at.
  // Com `<=` (código real) a sessão é revogada; com `<` (mutante) ela sobreviveria.
  const T = '2026-12-16T12:00:00.000Z';
  const { db, auth } = setup(adminUsers(), { now: () => new Date(T) });
  const login = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  const token = login.headers['set-cookie'].split(';')[0].replace('session=', '');
  const csrf = login.json.csrf;
  const out = await auth.logout({ req: req({ method: 'POST', url: '/api/admin/logout', headers: { cookie: `session=${token}`, origin: 'https://admin.kidev.tec.br', 'x-csrf-token': csrf } }) });
  assert.equal(out.status, 204);
  assert.equal(auth.valid(token), null, 'iat == revoked_at deve revogar (borda inclusiva)');
  db.close();
});

test('guard: GET precisa só de sessão; POST exige origin+csrf; sem sessão 401', async () => {
  const { db, auth } = setup(adminUsers());
  const login = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  const token = login.headers['set-cookie'].split(';')[0].replace('session=', '');
  const csrf = login.json.csrf;
  const guarded = auth.guard(async (ctx) => ({ status: 200, json: { user: ctx.session.u } }));
  const base = { cookie: `session=${token}` };

  assert.equal((await guarded({ req: req({ method: 'GET', url: '/api/admin/leads', headers: {} }) })).status, 401);
  const get = await guarded({ req: req({ method: 'GET', url: '/api/admin/leads', headers: base }) });
  assert.equal(get.status, 200);
  assert.deepEqual(get.json, { user: EMAIL });

  const post = (h) => guarded({ req: req({ method: 'PATCH', url: '/api/admin/leads/x', headers: h }) });
  assert.equal((await post(base)).status, 403);
  assert.equal((await post({ ...base, origin: 'https://admin.kidev.tec.br' })).status, 403);
  const ok = await post({ ...base, origin: 'https://admin.kidev.tec.br', 'x-csrf-token': csrf });
  assert.equal(ok.status, 200);
  db.close();
});

test('cookie parsing: sem cookie, cookie de outro nome, múltiplos cookies', async () => {
  const { db, auth } = setup(adminUsers());
  const login = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  const token = login.headers['set-cookie'].split(';')[0].replace('session=', '');
  const csrf = login.json.csrf;
  const guarded = auth.guard(async () => ({ status: 200, json: {} }));
  assert.equal((await guarded({ req: req({ method: 'GET', headers: { cookie: 'outro=1' } }) })).status, 401);
  const ok = await guarded({
    req: req({ method: 'PATCH', url: '/x', headers: { cookie: `a=1; session=${token}; b=2`, origin: 'https://admin.kidev.tec.br', 'x-csrf-token': csrf } }),
  });
  assert.equal(ok.status, 200);
  db.close();
});

// F2 (addendum §A): "restart" = novo makeAuthHandlers com MESMO banco e MESMO segredo.
const restart = (db, adminUsers, now) => makeAuthHandlers({ config: { allowedOrigins: [], adminOrigins: [], trustProxy: '', adminUsers, sessionSecret: 'segredo-de-teste' }, db, ...(now ? { now } : {}) });
const loginTok = async (auth) => {
  const out = await auth.login({ req: req({ body: { email: EMAIL, password: PASS } }) });
  return out.headers['set-cookie'].split(';')[0].replace('session=', '');
};

test('F2 restart sem mudança preserva sessão válida (mesmo banco/segredo)', async () => {
  const { db, auth } = setup(adminUsers());
  const users = adminUsers();
  const auth1 = restart(db, users);
  const token = await loginTok(auth1);
  const auth2 = restart(db, users); // reinício
  assert.equal(auth2.valid(token)?.u, EMAIL);
  assert.equal(auth.valid(token), null); // outro hash (setup gerou salt novo) ≠ credencial da sessão
  db.close();
});

test('F2 troca de senha (hash alterado) invalida a sessão antiga após restart', async () => {
  const { db } = setup(adminUsers());
  const token = await loginTok(restart(db, JSON.stringify({ [EMAIL]: hashPassword(PASS) })));
  const trocada = restart(db, JSON.stringify({ [EMAIL]: hashPassword('outra-senha-2') }));
  assert.equal(trocada.valid(token), null);
  db.close();
});

test('F2 remover administrador invalida a sessão; valor não-string também falha fechado', async () => {
  const { db } = setup(adminUsers());
  const users = JSON.stringify({ [EMAIL]: hashPassword(PASS) });
  const token = await loginTok(restart(db, users));
  assert.equal(restart(db, JSON.stringify({ outro: hashPassword(PASS) })).valid(token), null);
  assert.equal(restart(db, JSON.stringify({ [EMAIL]: 123 })).valid(token), null);
  assert.equal(restart(db, '{}').valid(token), null);
  db.close();
});

test('F4 login com identificadores inexistentes não cresce o limiter sem teto (cardinalidade)', async () => {
  const { db, auth } = setup(adminUsers());
  for (let i = 0; i < 30; i++) await auth.login({ req: req({ body: { email: `fantasma${i}@x.com`, password: 'x' }, ip: `10.9.${i}.1` }) });
  const real = await auth.login({ req: req({ body: { email: EMAIL, password: PASS }, ip: '10.8.8.8' }) });
  assert.equal(real.status, 200); // conta real não foi bloqueada por ruído de fantasmas
  db.close();
});

test('F4 conta ausente executa o mesmo scrypt que senha errada (sem diferença de trabalho)', async () => {
  const { db, auth } = setup(adminUsers());
  const t = async (email) => { const t0 = process.hrtime.bigint(); await auth.login({ req: req({ body: { email, password: 'x' }, ip: `10.7.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}` }) }); return Number(process.hrtime.bigint() - t0) / 1e6; };
  await t(EMAIL); // aquece
  const wrong = Math.min(await t(EMAIL), await t(EMAIL), await t(EMAIL));
  const absent = Math.min(await t('nao-existe@x.com'), await t('nao-existe2@x.com'), await t('nao-existe3@x.com'));
  assert.equal(absent > wrong * 0.5, true, `conta ausente muito mais rápida (${absent}ms vs ${wrong}ms): scrypt não equalizado`);
  db.close();
});
