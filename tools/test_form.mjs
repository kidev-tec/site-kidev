// Teste do núcleo do form de contato (SPEC-FORM-1 AC-21). Dev-only: `node tools/test_form.mjs`.
// Sem dependências, sem package.json (ADR-001). Roda o MESMO arquivo servido ao browser.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../assets/js/consulta-form.js', import.meta.url), 'utf8');
const ctx = { window: {}, console, URL, JSON, Object }; // globais do browser que o vm nu não tem
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { submitLead, isEndpointAllowed, ENDPOINT_HOSTS } = ctx.window.KidevForm;

const ENDPOINT = 'https://admin.kidev.tec.br/api/leads';
const data = { nome: 'Ana Souza', email: 'ana@ex.com', servico: 'Tecnologia e IA', mensagem: 'Preciso de um sistema.', _gotcha: '' };
const resp = (status, body) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => body });
const run = (fetchImpl, endpoint = ENDPOINT) => submitLead({ endpoint, data, fetchImpl });
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

await t('201 => success (unico caminho de sucesso)', async () => {
  const r = await run(resp(201, { id: 'x' }));
  assert.equal(r.kind, 'success');
});
await t('200/202/204 NAO sao sucesso (so 201 real)', async () => {
  for (const s of [200, 202, 204]) assert.notEqual((await run(resp(s, {}))).kind, 'success', 'status ' + s);
});
await t('POST JSON com campos do contrato e _gotcha', async () => {
  let call;
  await run(async (url, init) => { call = { url, init }; return { status: 201, ok: true, json: async () => ({}) }; });
  assert.equal(call.url, ENDPOINT);
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(call.init.body), data);
});
await t('400 real do backend: fields é ARRAY de nomes (contrato server/src/leads.js)', async () => {
  const r = await run(resp(400, { error: 'validation', fields: ['email'] }));
  assert.equal(r.kind, 'field-error');
  assert.match(r.message, /e-?mail/i);
  assert.deepEqual(r.fields, ['email']);
});
await t('repro AC-21: mensagem curta => 400 fields=["mensagem"], UI aponta o campo (nao generico)', async () => {
  const r = await run(resp(400, { error: 'validation', fields: ['mensagem'] }));
  assert.equal(r.kind, 'field-error');
  assert.match(r.message, /mensagem/);
  assert.deepEqual(r.fields, ['mensagem']);
});
await t('400 sem fields => field-error generico (nao sucesso)', async () => {
  const r = await run(resp(400, {}));
  assert.equal(r.kind, 'field-error');
  assert.ok(r.message.length > 5);
});
await t('422 tratado como 400; objeto campo->mensagem tambem aceito (tolerancia)', async () => {
  assert.equal((await run(resp(422, { fields: { nome: 'x' } }))).kind, 'field-error');
});
await t('429 => rate-limit com mensagem propria', async () => {
  const r = await run(resp(429, {}));
  assert.equal(r.kind, 'rate-limit');
  assert.match(r.message, /tentativas/i);
});
await t('403/413/415/5xx => fallback', async () => {
  for (const s of [403, 413, 415, 500, 502, 503]) assert.equal((await run(resp(s, {}))).kind, 'fallback', 'status ' + s);
});
await t('erro de rede (fetch rejeita) => fallback', async () => {
  assert.equal((await run(async () => { throw new TypeError('Failed to fetch'); })).kind, 'fallback');
});
await t('resposta 201 com json invalido continua sucesso', async () => {
  const r = await run(async () => ({ status: 201, ok: true, json: async () => { throw new SyntaxError('x'); } }));
  assert.equal(r.kind, 'success');
});
await t('endpoint vazio => fallback SEM chamar fetch', async () => {
  let called = false;
  const r = await run(async () => { called = true; }, '');
  assert.equal(r.kind, 'fallback');
  assert.equal(called, false);
});
await t('endpoint nao-https ou host fora da allowlist => fallback SEM fetch', async () => {
  for (const e of ['http://admin.kidev.tec.br/api/leads', 'https://evil.example/api/leads', 'https://admin.kidev.tec.br.evil.com/api/leads', 'javascript:alert(1)', 'nao-url']) {
    let called = false;
    const r = await run(async () => { called = true; }, e);
    assert.equal(r.kind, 'fallback', e);
    assert.equal(called, false, e);
  }
});
await t('isEndpointAllowed: prod ok; allowlist contem so hosts KIDEV', async () => {
  assert.equal(isEndpointAllowed(ENDPOINT), true);
  assert.ok(ENDPOINT_HOSTS.includes('admin.kidev.tec.br'));
  assert.ok(ENDPOINT_HOSTS.every(h => h.endsWith('kidev.tec.br')));
});
await t('honeypot preenchido => nao envia e nao mostra sucesso', async () => {
  let called = false;
  const r = await submitLead({ endpoint: ENDPOINT, data: { ...data, _gotcha: 'bot' }, fetchImpl: async () => { called = true; } });
  assert.equal(called, false);
  assert.equal(r.kind, 'ignored');
});
console.log(`${n} testes OK`);
