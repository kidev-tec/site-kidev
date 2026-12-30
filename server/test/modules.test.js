import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start, ADMIN_ORIGIN, ORIGIN } from './helpers.js';
import { hashPassword } from '../src/password.js';
import { modules } from '../src/modules.js';

const EMAIL = 'ezequias@kidev.tec.br';
const PASS = 'senhaforte-1';

async function boot(over = {}) {
  const adminUsers = JSON.stringify({ [EMAIL]: hashPassword(PASS) });
  const s = await start({ adminUsers, ...over }, { startWorker: false });
  const login = async () => {
    const r = await fetch(`${s.base}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASS }) });
    return { cookie: r.headers.get('set-cookie').split(';')[0], csrf: (await r.json()).csrf };
  };
  const get = (path, cookie, headers = {}) => fetch(`${s.base}${path}`, { redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...headers } });
  const form = (path, fields, { cookie, origin = ADMIN_ORIGIN, csrf, header } = {}) => fetch(`${s.base}${path}`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), ...(header ? { 'x-csrf-token': header } : {}) },
    body: new URLSearchParams({ ...(csrf !== undefined ? { _csrf: csrf } : {}), ...fields }).toString(),
  });
  const seed = (n, over2 = () => ({})) => {
    const ins = s.db.prepare('INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,status,email_status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
    for (let i = 0; i < n; i++) {
      const o = { status: 'NEW', email_status: 'SENT', ...over2(i) };
      const ts = `2026-01-01T10:${String(i % 60).padStart(2, '0')}:00.000Z`;
      ins.run(`id-${String(i).padStart(3, '0')}`, `Nome ${i}`, `n${i}@x.com`, 'IA', 'msg', 'kidev.tec.br', 'h', o.status, o.email_status, ts, ts);
    }
  };
  return { ...s, login, get, form, seed };
}

test('registro de módulos: só leads', () => {
  assert.equal(modules.length, 1);
  assert.deepEqual(Object.keys(modules[0]).sort(), ['handler', 'path', 'title']);
  assert.equal(modules[0].path, '/admin/leads');
  assert.equal(modules[0].title, 'Leads');
  assert.equal(typeof modules[0].handler, 'function');
});

test('AC-11 sem sessão: /admin/* → 302 /admin/login (nunca 200); POST também', async () => {
  let t;
  try {
    t = await boot();
  for (const p of ['/admin', '/admin/leads', '/admin/leads/x']) {
    const r = await t.get(p);
    assert.equal(r.status, 302, p);
    assert.equal(r.headers.get('location'), '/admin/login');
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
  const p = await t.form('/admin/leads/x/status', { status: 'WON' });
  assert.equal(p.status, 302);
  } finally {
    await t.close();
  }
});

test('/admin autenticado → 302 /admin/leads', async () => {
  let t;
  try {
    t = await boot();
  const { cookie } = await t.login();
  const r = await t.get('/admin', cookie);
  assert.equal(r.status, 302);
  assert.equal(r.headers.get('location'), '/admin/leads');
  } finally {
    await t.close();
  }
});

test('status/resend sem `now` injetado usam relógio real (prod)', async () => {
  let t;
  try {
    t = await boot();
  t.seed(1);
  const { cookie, csrf } = await t.login();
  const r = await t.form('/admin/leads/id-000/status', { status: 'QUALIFIED' }, { cookie, csrf });
  assert.equal(r.status, 303);
  assert.ok(Date.parse(t.db.prepare('SELECT updated_at FROM contact_leads WHERE id=?').get('id-000').updated_at) > Date.parse('2026-01-02'));
  } finally {
    await t.close();
  }
});

test('login page pública, CSP estrita + assets externos', async () => {
  let t;
  try {
    t = await boot();
  const r = await t.get('/admin/login');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal(r.headers.get('content-security-policy'), "default-src 'self'; script-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(await r.text(), /<form/);
  const css = await t.get('/admin/admin.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const js = await t.get('/admin/login.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  assert.ok(!/eval\(|innerHTML/.test(await js.text()));
  } finally {
    await t.close();
  }
});

test('AC-13 lista paginada 25/pág, created_at desc id desc, filtro por status, email_status', async () => {
  let t;
  try {
    t = await boot();
  t.seed(30, (i) => ({ status: i % 2 ? 'CONTACTED' : 'NEW', email_status: i === 29 ? 'FAILED' : 'SENT' }));
  const { cookie } = await t.login();
  const p1 = await (await t.get('/admin/leads', cookie)).text();
  assert.match(p1, /Página 1 de 2/);
  assert.equal((p1.match(/href="\/admin\/leads\/id-/g) ?? []).length, 25);
  assert.ok(p1.indexOf('id-029') < p1.indexOf('id-028'), 'created_at desc');
  assert.ok(!p1.includes('id-004"'), 'id-004 fica na página 2');
  assert.match(p1, /FAILED/);
  const p2 = await (await t.get('/admin/leads?page=2', cookie)).text();
  assert.equal((p2.match(/href="\/admin\/leads\/id-/g) ?? []).length, 5);
  const f = await (await t.get('/admin/leads?status=CONTACTED', cookie)).text();
  assert.equal((f.match(/href="\/admin\/leads\/id-/g) ?? []).length, 15);
  assert.ok(!f.includes('Nome 0<'));
  const r = await t.get('/admin/leads', cookie);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-security-policy'), /^default-src 'self'/);
  } finally {
    await t.close();
  }
});

test('lista: empate de created_at ordena por id desc; page inválida→1; page além→última; status inválido→400', async () => {
  let t;
  try {
    t = await boot();
  const ins = t.db.prepare('INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)');
  for (const id of ['a', 'b', 'c']) ins.run(id, id, 'e@x.com', 's', 'm', 'o', 'h', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  const { cookie } = await t.login();
  const body = await (await t.get('/admin/leads', cookie)).text();
  assert.ok(body.indexOf('/admin/leads/c"') < body.indexOf('/admin/leads/b"') && body.indexOf('/admin/leads/b"') < body.indexOf('/admin/leads/a"'));
  for (const q of ['page=abc', 'page=0', 'page=-3']) assert.match(await (await t.get(`/admin/leads?${q}`, cookie)).text(), /Página 1 de 1/, q);
  assert.match(await (await t.get('/admin/leads?page=99', cookie)).text(), /Página 1 de 1/);
  assert.equal((await t.get('/admin/leads?status=HACK', cookie)).status, 400);
  } finally {
    await t.close();
  }
});

test('lista vazia: estado vazio', async () => {
  let t;
  try {
    t = await boot();
  const { cookie } = await t.login();
  assert.match(await (await t.get('/admin/leads', cookie)).text(), /Nenhum lead/);
  } finally {
    await t.close();
  }
});

test('detalhe: 200 com dados; 404 inexistente (HTML, escapado)', async () => {
  let t;
  try {
    t = await boot();
  t.seed(1);
  const { cookie } = await t.login();
  const ok = await t.get('/admin/leads/id-000', cookie);
  assert.equal(ok.status, 200);
  assert.match(await ok.text(), /Nome 0/);
  const nf = await t.get('/admin/leads/nao-existe', cookie);
  assert.equal(nf.status, 404);
  assert.match(nf.headers.get('content-type'), /text\/html/);
  } finally {
    await t.close();
  }
});

test('AC-16 XSS e2e: <script> em mensagem/nome renderiza inerte na lista e no detalhe', async () => {
  let t;
  try {
    t = await boot();
  const evil = '<script>window.pwn=1</script><img src=x onerror=alert(1)>';
  t.db.prepare('INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run('xss', evil, 'e@x.com', evil, evil, evil, 'h', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
  const { cookie } = await t.login();
  for (const p of ['/admin/leads', '/admin/leads/xss']) {
    const html = await (await t.get(p, cookie)).text();
    assert.ok(!html.includes('<script>window.pwn'), p);
    assert.ok(!html.includes('<img src=x'), p);
    assert.ok(html.includes('&lt;script&gt;window.pwn=1&lt;/script&gt;'), p);
  }
  } finally {
    await t.close();
  }
});

test('AC-14 status: sem csrf/origin errada → 403; válido atualiza status+updated_at; enum inválido → 400; inexistente → 404', async () => {
  let t;
  try {
    t = await boot();
  t.seed(1);
  const { cookie, csrf } = await t.login();
  const before = t.db.prepare('SELECT updated_at FROM contact_leads WHERE id=?').get('id-000').updated_at;

  assert.equal((await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie })).status, 403); // sem csrf
  assert.equal((await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie, csrf: 'errado' })).status, 403);
  assert.equal((await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie, csrf, origin: 'https://evil.com' })).status, 403);
  assert.equal((await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie, csrf, origin: null })).status, 403);
  assert.equal(t.db.prepare('SELECT status FROM contact_leads WHERE id=?').get('id-000').status, 'NEW');

  assert.equal((await t.form('/admin/leads/id-000/status', { status: 'HACK' }, { cookie, csrf })).status, 400);
  assert.equal((await t.form('/admin/leads/id-000/status', {}, { cookie, csrf })).status, 400);
  assert.equal((await t.form('/admin/leads/nope/status', { status: 'WON' }, { cookie, csrf })).status, 404);

  const ok = await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie, csrf });
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('location'), '/admin/leads/id-000');
  const row = t.db.prepare('SELECT status, updated_at FROM contact_leads WHERE id=?').get('id-000');
  assert.equal(row.status, 'WON');
  assert.notEqual(row.updated_at, before);

  // csrf também aceito via header x-csrf-token (clientes não-form)
  const viaHeader = await t.form('/admin/leads/id-000/status', { status: 'LOST' }, { cookie, header: csrf });
  assert.equal(viaHeader.status, 303);
  assert.equal(t.db.prepare('SELECT status FROM contact_leads WHERE id=?').get('id-000').status, 'LOST');
  } finally {
    await t.close();
  }
});

test('AC-15 resend atômico: só FAILED → PENDING attempts=0; outros → 409 sem mudar', async () => {
  let t;
  try {
    t = await boot();
  t.seed(2, (i) => ({ email_status: i === 0 ? 'FAILED' : 'SENT' }));
  t.db.prepare("UPDATE contact_leads SET email_attempts=5, email_next_at='2099-01-01', email_last_error='SEND_FAILED' WHERE id='id-000'").run();
  const { cookie, csrf } = await t.login();

  assert.equal((await t.form('/admin/leads/id-000/resend', {}, { cookie })).status, 403);
  assert.equal((await t.form('/admin/leads/id-001/resend', {}, { cookie, csrf })).status, 409);
  assert.equal(t.db.prepare('SELECT email_status FROM contact_leads WHERE id=?').get('id-001').email_status, 'SENT');
  assert.equal((await t.form('/admin/leads/nope/resend', {}, { cookie, csrf })).status, 404);

  const ok = await t.form('/admin/leads/id-000/resend', {}, { cookie, csrf });
  assert.equal(ok.status, 303);
  const row = t.db.prepare('SELECT email_status, email_attempts, email_next_at, email_last_error FROM contact_leads WHERE id=?').get('id-000');
  assert.deepEqual({ ...row }, { email_status: 'PENDING', email_attempts: 0, email_next_at: null, email_last_error: null });
  // segundo reenvio (já PENDING) → 409: UPDATE condicional, sem corrida
  assert.equal((await t.form('/admin/leads/id-000/resend', {}, { cookie, csrf })).status, 409);
  } finally {
    await t.close();
  }
});

test('body de form grande → 413; sessão revogada no logout volta a 302', async () => {
  let t;
  try {
    t = await boot();
  t.seed(1);
  const { cookie, csrf } = await t.login();
  const big = await fetch(`${t.base}/admin/leads/id-000/status`, {
    method: 'POST', headers: { cookie, origin: ADMIN_ORIGIN, 'content-type': 'application/x-www-form-urlencoded' }, body: `_csrf=${csrf}&status=${'A'.repeat(20_000)}`,
  });
  assert.equal(big.status, 413);
  await fetch(`${t.base}/api/admin/logout`, { method: 'POST', headers: { cookie, origin: ADMIN_ORIGIN, 'x-csrf-token': csrf } });
  assert.equal((await t.get('/admin/leads', cookie)).status, 302);
  } finally {
    await t.close();
  }
});

test('sem PII em log: nome/email do lead não aparecem nos logs de request', async () => {
  let t;
  try {
    t = await boot();
  t.seed(1);
  const { cookie } = await t.login();
  await t.get('/admin/leads/id-000', cookie);
  assert.ok(!t.logs.join('\n').match(/Nome 0|n0@x\.com/));
  } finally {
    await t.close();
  }
});

test('erro interno no dashboard → 500 HTML genérico sem vazar', async () => {
  let t;
  try {
    t = await boot();
  const { cookie } = await t.login();
  t.db.exec('ALTER TABLE contact_leads RENAME TO contact_leads_bak');
  const r = await t.get('/admin/leads', cookie);
  assert.equal(r.status, 500);
  const txt = await r.text();
  assert.ok(!/contact_leads|SQL|no such table/i.test(txt));
  t.db.exec('ALTER TABLE contact_leads_bak RENAME TO contact_leads');
  } finally {
    await t.close();
  }
});

test('F1 origem do painel ≠ CORS público: status/resend/logout aceitos com origem admin; origem do site público NÃO muta', async () => {
  let t;
  try {
    t = await boot();
    t.seed(2, (i) => (i === 1 ? { email_status: 'FAILED' } : {}));
    const { cookie, csrf } = await t.login();
    // origem do site público (allowedOrigins) NÃO autoriza mutação do painel
    assert.equal((await t.form('/admin/leads/id-000/status', { status: 'WON' }, { cookie, csrf, origin: ORIGIN })).status, 403);
    assert.equal(t.db.prepare('SELECT status FROM contact_leads WHERE id=?').get('id-000').status, 'NEW');
    const lo403 = await fetch(`${t.base}/api/admin/logout`, { method: 'POST', headers: { cookie, origin: ORIGIN, 'x-csrf-token': csrf } });
    assert.equal(lo403.status, 403);
    // origem real do painel: status + reenvio + logout aceitos
    assert.equal((await t.form('/admin/leads/id-000/status', { status: 'CONTACTED' }, { cookie, csrf })).status, 303);
    assert.equal(t.db.prepare('SELECT status FROM contact_leads WHERE id=?').get('id-000').status, 'CONTACTED');
    assert.equal((await t.form('/admin/leads/id-001/resend', {}, { cookie, csrf })).status, 303);
    assert.equal(t.db.prepare('SELECT email_status FROM contact_leads WHERE id=?').get('id-001').email_status, 'PENDING');
    const lo = await fetch(`${t.base}/api/admin/logout`, { method: 'POST', headers: { cookie, origin: ADMIN_ORIGIN, 'x-csrf-token': csrf } });
    assert.equal(lo.status, 204);
    assert.equal((await t.get('/admin/leads', cookie)).status, 302); // sessão revogada de fato
  } finally {
    await t.close();
  }
});

test('F1 CORS público do formulário NÃO ganhou a origem do painel (sem abrir CORS)', async () => {
  const t = await boot();
  try {
    const r = await fetch(`${t.base}/api/leads`, { method: 'OPTIONS', headers: { origin: ADMIN_ORIGIN } });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
  } finally {
    await t.close();
  }
});

test('F3 PII em pathname/query/corpo não chega ao sink do log (404, 405, rota válida)', async () => {
  const t = await boot();
  try {
    const M = 'PII-MARKER-7f3a';
    await fetch(`${t.base}/${M}@x.com/${M}?email=${M}`);                              // 404
    await fetch(`${t.base}/health/${M}`, { method: 'POST', body: M });               // 404
    await fetch(`${t.base}/admin/leads/${M}@x.com?q=${M}`, { redirect: 'manual' });  // rota válida (302 sem sessão)
    await fetch(`${t.base}/api/leads`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nome: M }) }); // 405
    const all = t.logs.join('\n');
    assert.equal(t.logs.length >= 4, true);
    assert.equal(all.includes(M), false, 'marcador sintético vazou para o log');
    const routes = t.logs.map((l) => JSON.parse(l).route);
    assert.deepEqual(routes.slice(0, 4), ['<unmatched>', '<unmatched>', '/admin/leads/:id', '<method-not-allowed>']);
  } finally {
    await t.close();
  }
});
