import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeMailer, buildMessage } from '../src/mailer.js';

const SMTP = { host: 'h', port: 587, user: 'u', pass: 'secret-pass', from: 'noreply@kidev.tec.br' };
const LEAD = { id: 'l1', nome: 'Maria Souza', email: 'maria@exemplo.com', servico: 'Tecnologia e IA', mensagem: 'Quero proposta.' };

test('AC-03 buildMessage: From=SMTP_FROM, To=LEADS_NOTIFY_TO, Reply-To=lead, texto puro', () => {
  const m = buildMessage({ from: SMTP.from, notifyTo: 'x@kidev.tec.br', lead: LEAD });
  assert.equal(m.from, 'noreply@kidev.tec.br');
  assert.equal(m.to, 'x@kidev.tec.br');
  assert.equal(m.replyTo, 'maria@exemplo.com');
  assert.equal(m.subject, 'Novo contato pelo site KIDEV');
  assert.equal(m.html, undefined);
  for (const s of [LEAD.nome, LEAD.email, LEAD.servico, LEAD.mensagem]) assert.ok(m.text.includes(s));
});

test('AC-03 send: entrega ao transport e resolve', async () => {
  const sent = [];
  const cfg = [];
  const mailer = makeMailer({ smtp: SMTP, notifyTo: 'x@kidev.tec.br', createTransport: (c) => { cfg.push(c); return { sendMail: async (m) => sent.push(m) }; } });
  await mailer.send(LEAD);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].replyTo, 'maria@exemplo.com');
  assert.deepEqual(cfg[0], { host: 'h', port: 587, secure: false, requireTLS: true, tls: { rejectUnauthorized: true }, auth: { user: 'u', pass: 'secret-pass' } });
});

test('send: propaga falha do transport; transport criado uma vez (lazy)', async () => {
  let created = 0;
  const mailer = makeMailer({ smtp: SMTP, notifyTo: 'x', createTransport: () => { created++; return { sendMail: async () => { throw new Error('boom'); } }; } });
  await assert.rejects(() => mailer.send(LEAD), /boom/);
  await assert.rejects(() => mailer.send(LEAD), /boom/);
  assert.equal(created, 1);
});

test('send: default createTransport é o do nodemailer (sem rede ao construir)', () => {
  const mailer = makeMailer({ smtp: SMTP, notifyTo: 'x' });
  assert.equal(typeof mailer.send, 'function');
});

const cfgFor = (port) => {
  let c;
  makeMailer({ smtp: { ...SMTP, port }, notifyTo: 'x', createTransport: (o) => { c = o; return { sendMail: async () => {} }; } }).send(LEAD);
  return c;
};

test('F5R2 TLS: 465 = TLS implícito (secure), sem STARTTLS opcional', () => {
  const c = cfgFor(465);
  assert.equal(c.secure, true);
  assert.equal(c.tls.rejectUnauthorized, true);
});

test('F5R2 TLS: 587 = STARTTLS obrigatório (requireTLS) — nunca cai p/ texto puro', () => {
  const c = cfgFor(587);
  assert.equal(c.secure, false);
  assert.equal(c.requireTLS, true);
  assert.equal(c.tls.rejectUnauthorized, true);
});

test('F5R2 TLS: porta não-padrão também exige TLS e valida certificado; nunca ignoreTLS/rejectUnauthorized=false', () => {
  for (const port of [25, 2525, 8025]) {
    const c = cfgFor(port);
    assert.equal(c.requireTLS, true);
    assert.equal(c.tls.rejectUnauthorized, true);
    assert.equal(c.ignoreTLS, undefined);
  }
});
