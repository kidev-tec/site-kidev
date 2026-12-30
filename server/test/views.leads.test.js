import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc, listPage, detailPage, loginPage, errorPage, STATUSES } from '../src/views/leads.js';

const lead = (over = {}) => ({
  id: 'id-1', nome: 'Maria', email: 'm@x.com', servico: 'IA', mensagem: 'oi', origem: 'kidev.tec.br',
  status: 'NEW', email_status: 'PENDING', email_attempts: 0, email_last_error: null,
  created_at: '2026-01-01T10:00:00.000Z', updated_at: '2026-01-01T10:00:00.000Z', ...over,
});

test('esc escapa & < > " \' e coage não-string', () => {
  assert.equal(esc('<script>"a" & \'b\'</script>'), '&lt;script&gt;&quot;a&quot; &amp; &#39;b&#39;&lt;/script&gt;');
  assert.equal(esc(null), '');
  assert.equal(esc(undefined), '');
  assert.equal(esc(5), '5');
});

test('AC-16 todo campo do lead é escapado na lista e no detalhe', () => {
  const evil = '<script>alert(1)</script>';
  const l = lead({ nome: evil, email: evil, servico: evil, mensagem: evil, origem: evil, email_last_error: evil });
  for (const html of [listPage({ leads: [l], status: '', page: 1, pages: 1, total: 1, csrf: 'c' }), detailPage({ lead: l, csrf: 'c' })]) {
    assert.ok(!html.includes('<script>alert'), 'script cru presente');
  }
  assert.ok(detailPage({ lead: l, csrf: 'c' }).includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('lista: estado vazio, filtro com labels, paginação, email_status, sem inline script', () => {
  const empty = listPage({ leads: [], status: '', page: 1, pages: 1, total: 0, csrf: 'c' });
  assert.match(empty, /Nenhum lead/);
  assert.match(empty, /<label for="status">/);
  assert.match(empty, /<main/);
  assert.ok(!/<script(?![^>]*\ssrc=)/.test(empty), 'inline script');
  assert.ok(!/\sstyle=|\son\w+=/.test(empty), 'inline style/handler');

  const full = listPage({ leads: [lead(), lead({ id: 'id-2', email_status: 'FAILED' })], status: 'NEW', page: 2, pages: 3, total: 60, csrf: 'c' });
  assert.match(full, /href="\/admin\/leads\/id-1"/);
  assert.match(full, /FAILED/);
  assert.match(full, /<option value="NEW" selected>/);
  assert.match(full, /href="\/admin\/leads\?status=NEW&amp;page=1"/);
  assert.match(full, /href="\/admin\/leads\?status=NEW&amp;page=3"/);
  assert.match(full, /Página 2 de 3/);

  const first = listPage({ leads: [lead()], status: '', page: 1, pages: 1, total: 1, csrf: 'c' });
  assert.ok(!/Anterior|Próxima/.test(first.replace(/<span[^>]*>(Anterior|Próxima)<\/span>/g, '')));
});

test('detalhe: form status com csrf, resend só quando FAILED', () => {
  const ok = detailPage({ lead: lead(), csrf: 'tok' });
  assert.match(ok, /action="\/admin\/leads\/id-1\/status"/);
  assert.match(ok, /name="_csrf" value="tok"/);
  for (const s of STATUSES) assert.match(ok, new RegExp(`<option value="${s}"`));
  assert.ok(!ok.includes('/resend'));

  const failed = detailPage({ lead: lead({ email_status: 'FAILED', email_last_error: 'SEND_FAILED' }), csrf: 'tok' });
  assert.match(failed, /action="\/admin\/leads\/id-1\/resend"/);
  assert.match(failed, /SEND_FAILED/);

  assert.match(detailPage({ lead: lead({ status: 'WON' }), csrf: 't' }), /<option value="WON" selected>/);
});

test('login e erro: labels, csp-safe (script externo), mensagem escapada', () => {
  const login = loginPage();
  assert.match(login, /<label for="email">/);
  assert.match(login, /<label for="password">/);
  assert.match(login, /<script src="\/admin\/login\.js"><\/script>/);
  assert.match(login, /role="alert"/);
  const err = errorPage({ code: 404, message: '<b>x</b>' });
  assert.match(err, /404/);
  assert.ok(!err.includes('<b>x</b>'));
});
