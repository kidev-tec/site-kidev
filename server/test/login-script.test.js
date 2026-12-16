import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Executa o login.js REAL (servido por /admin/login.js) num contexto node:vm com DOM fake mínimo.
const SRC_URL = new URL('../src/assets/login.js', import.meta.url);

function el(extra = {}) {
  const handlers = {};
  return { handlers, addEventListener: (t, fn) => { handlers[t] = fn; }, ...extra };
}

function run({ withForm = true, withSair = true, withErro = true, fetchImpl } = {}) {
  const calls = [];
  const form = withForm ? el({ email: { value: 'a@b.c' }, password: { value: 'pw' } }) : null;
  const erro = el({ textContent: '', hidden: true });
  const sair = withSair ? el({ dataset: { csrf: 'tok-csrf' } }) : null;
  const byId = { login: form, erro: withErro ? erro : null, sair };
  const location = { href: '/admin/login' };
  const ctx = vm.createContext({
    document: { getElementById: (id) => byId[id] ?? null },
    location,
    JSON,
    fetch: (url, init) => { calls.push({ url, init }); return fetchImpl(url, init); },
  });
  vm.runInContext(readFileSync(SRC_URL, 'utf8'), ctx, { filename: fileURLToPath(SRC_URL) });
  return { form, erro, sair, location, calls };
}

const submit = (form) => form.handlers.submit({ preventDefault() { form.prevented = true; } });
const resp = (status) => Promise.resolve({ ok: status >= 200 && status < 300, status });

test('login.js: sucesso faz POST JSON com credenciais e redireciona para /admin/leads', async () => {
  const { form, erro, location, calls } = run({ fetchImpl: () => resp(200) });
  await submit(form);
  assert.equal(form.prevented, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/admin/login');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'same-origin');
  assert.equal(calls[0].init.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0].init.body), { email: 'a@b.c', password: 'pw' });
  assert.equal(location.href, '/admin/leads');
  assert.equal(erro.hidden, true);
});

test('login.js: 401 mostra "Credenciais inválidas." e não redireciona', async () => {
  const { form, erro, location } = run({ fetchImpl: () => resp(401) });
  await submit(form);
  assert.equal(erro.textContent, 'Credenciais inválidas.');
  assert.equal(erro.hidden, false);
  assert.equal(location.href, '/admin/login');
});

test('login.js: 429 mostra mensagem de muitas tentativas', async () => {
  const { form, erro, location } = run({ fetchImpl: () => resp(429) });
  await submit(form);
  assert.equal(erro.textContent, 'Muitas tentativas. Aguarde alguns minutos.');
  assert.equal(erro.hidden, false);
  assert.equal(location.href, '/admin/login');
});

test('login.js: erro de rede propaga rejeição e não redireciona nem exibe erro', async () => {
  const { form, erro, location } = run({ fetchImpl: () => Promise.reject(new Error('rede')) });
  await assert.rejects(() => submit(form), /rede/);
  assert.equal(erro.hidden, true);
  assert.equal(location.href, '/admin/login');
});

test('login.js: logout faz POST com x-csrf-token, sem body, e volta para /admin/login', async () => {
  const { sair, location, calls } = run({ withForm: false, fetchImpl: () => resp(204) });
  location.href = '/admin/leads';
  await sair.handlers.click();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/admin/logout');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers['x-csrf-token'], 'tok-csrf');
  assert.equal(calls[0].init.body, null);
  assert.equal(location.href, '/admin/login');
});

test('login.js: página sem #login nem #sair não registra handlers nem chama fetch', () => {
  const { calls } = run({ withForm: false, withSair: false, fetchImpl: () => assert.fail('fetch não deve ser chamado') });
  assert.equal(calls.length, 0);
});

test('F1 login.js: logout recusado (403) NÃO redireciona nem declara êxito; mostra erro', async () => {
  const { sair, location, calls, erro } = run({ withForm: false, fetchImpl: () => resp(403) });
  location.href = '/admin/leads';
  await sair.handlers.click();
  assert.equal(calls.length, 1);
  assert.equal(location.href, '/admin/leads');
  assert.equal(erro.hidden, false);
  assert.equal(erro.textContent, 'Não foi possível sair agora. Tente novamente.');
});

test('F1 login.js: logout recusado sem #erro na página não lança nem redireciona', async () => {
  const { sair, location } = run({ withForm: false, withErro: false, fetchImpl: () => resp(403) });
  location.href = '/admin/leads';
  await sair.handlers.click();
  assert.equal(location.href, '/admin/leads');
});
