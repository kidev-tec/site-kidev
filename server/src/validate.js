export const SERVICOS = ['Consultoria estratégica', 'Tecnologia e IA', 'Preciso de orientação'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// remove controles (mantém \n e \t só onde permitido)
const strip = (s, keepNl) => s.replace(keepNl ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '');

export function validateLead(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const str = (v) => (typeof v === 'string' ? v : '');
  const nome = strip(str(b.nome), false).trim();
  const email = str(b.email).trim();
  const mensagem = strip(str(b.mensagem), true).trim();
  const fields = [];
  if (nome.length < 2 || nome.length > 100) fields.push('nome');
  if (email.length > 254 || !EMAIL_RE.test(email)) fields.push('email');
  if (!SERVICOS.includes(b.servico)) fields.push('servico');
  if (mensagem.length < 10 || mensagem.length > 2000) fields.push('mensagem');
  if (fields.length) return { fields };
  return { fields, value: { nome, email, servico: b.servico, mensagem } };
}
