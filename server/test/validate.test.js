import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateLead, SERVICOS } from '../src/validate.js';

const ok = { nome: 'Maria Souza', email: 'maria@exemplo.com', servico: SERVICOS[0], mensagem: 'Quero uma proposta de consultoria.' };

test('AC-08 válido normaliza (trim) e devolve value', () => {
  const r = validateLead({ ...ok, nome: '  Maria Souza  ', _gotcha: '' });
  assert.deepEqual(r.fields, []);
  assert.equal(r.value.nome, 'Maria Souza');
});

test('SERVICOS é o enum da SPEC D8', () => {
  assert.deepEqual(SERVICOS, ['Consultoria estratégica', 'Tecnologia e IA', 'Preciso de orientação']);
});

const bad = [
  ['nome curto', { nome: 'A' }, 'nome'],
  ['nome longo', { nome: 'x'.repeat(101) }, 'nome'],
  ['nome não-string', { nome: 5 }, 'nome'],
  ['nome ausente', { nome: undefined }, 'nome'],
  ['email sem @', { email: 'abc' }, 'email'],
  ['email >254', { email: 'a'.repeat(250) + '@x.com' }, 'email'],
  ['email com espaço', { email: 'a b@x.com' }, 'email'],
  ['email com CRLF (header injection)', { email: 'a@x.com\r\nBcc: z@z.com' }, 'email'],
  ['servico fora do enum', { servico: 'Outro' }, 'servico'],
  ['mensagem curta', { mensagem: 'curta' }, 'mensagem'],
  ['mensagem longa', { mensagem: 'x'.repeat(2001) }, 'mensagem'],
  ['mensagem não-string', { mensagem: {} }, 'mensagem'],
];
for (const [name, patch, field] of bad) {
  test(`AC-08 inválido: ${name}`, () => {
    const r = validateLead({ ...ok, ...patch });
    assert.ok(r.fields.includes(field), JSON.stringify(r));
    assert.equal(r.value, undefined);
  });
}

test('AC-08 vários campos inválidos listados juntos', () => {
  assert.deepEqual(validateLead({}).fields.sort(), ['email', 'mensagem', 'nome', 'servico']);
});

test('caracteres de controle removidos (mantém \\n em mensagem)', () => {
  const r = validateLead({ ...ok, nome: 'Mar\u0000ia\u0007 S', mensagem: 'linha um\nlinha dois\u0008 ok' });
  assert.equal(r.value.nome, 'Maria S');
  assert.equal(r.value.mensagem, 'linha um\nlinha dois ok');
});

test('body não-objeto => todos os campos inválidos', () => {
  assert.equal(validateLead(null).fields.length, 4);
  assert.equal(validateLead([]).fields.length, 4);
  assert.equal(validateLead('x').fields.length, 4);
});
