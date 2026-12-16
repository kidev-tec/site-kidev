/* KIDEV TEC — núcleo do form de contato (SPEC-FORM-1 D10). Sem build; testado por tools/test_form.mjs.
 * Config: atributo data-endpoint do <form id="consulta-form"> em index.html.
 *   produção : https://admin.kidev.tec.br/api/leads
 *   staging  : adicionar o host em ENDPOINT_HOSTS e trocar data-endpoint na branch de preview.
 * Vazio ou fora da allowlist => sem fetch, só fallback WhatsApp. Sucesso SOMENTE com HTTP 201. */
(function (root) {
  'use strict';
  // ponytail: allowlist embutida; novo ambiente = editar esta lista (sem config dinâmica).
  var ENDPOINT_HOSTS = ['admin.kidev.tec.br'];
  var LABELS = { nome: 'nome', email: 'e-mail', servico: 'área de interesse', mensagem: 'mensagem' };

  function isEndpointAllowed(endpoint) {
    try {
      var u = new URL(endpoint);
      return u.protocol === 'https:' && ENDPOINT_HOSTS.indexOf(u.hostname) !== -1;
    } catch (e) { return false; }
  }

  function fieldError(body) {
    // Contrato real do backend (server/src/leads.js): 400 {"error":"validation","fields":["mensagem"]} — ARRAY de nomes.
    // Objeto campo->mensagem também aceito (tolerância), mas o backend KIDEV envia array.
    var raw = body && body.fields;
    var keys = Array.isArray(raw) ? raw : (raw && typeof raw === 'object' ? Object.keys(raw) : []);
    var fields = keys.filter(function (k) { return LABELS[k]; });
    var message = fields.length
      ? 'Confira o(s) campo(s): ' + fields.map(function (k) { return LABELS[k]; }).join(', ') + '.'
      : 'Confira os dados informados e tente novamente.';
    return { kind: 'field-error', message: message, fields: fields };
  }

  // Resolve sempre (nunca lança). kind: success | field-error | rate-limit | fallback | ignored.
  async function submitLead(opts) {
    var data = opts.data;
    if (data._gotcha) return { kind: 'ignored' };
    if (!isEndpointAllowed(opts.endpoint)) return { kind: 'fallback' };
    var res;
    try {
      res = await opts.fetchImpl(opts.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data)
      });
    } catch (e) { return { kind: 'fallback' }; }
    if (res.status === 201) return { kind: 'success' };
    if (res.status === 400 || res.status === 422) {
      var body = null;
      try { body = await res.json(); } catch (e) { /* corpo ilegível => mensagem genérica */ }
      return fieldError(body);
    }
    if (res.status === 429) return { kind: 'rate-limit', message: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.' };
    return { kind: 'fallback' };
  }

  root.KidevForm = { submitLead: submitLead, isEndpointAllowed: isEndpointAllowed, ENDPOINT_HOSTS: ENDPOINT_HOSTS };
})(typeof window !== 'undefined' ? window : this);
