import { makeApp } from '../src/app.js';

export const ORIGIN = 'https://kidev.tec.br'; // CORS público do formulário
export const ADMIN_ORIGIN = 'https://admin.kidev.tec.br'; // origem do painel (config.adminOrigins)
export const VALID = { nome: 'Maria Souza', email: 'maria@exemplo.com', servico: 'Tecnologia e IA', mensagem: 'Quero uma proposta para automatizar o atendimento.' };

export const baseConfig = (over = {}) => ({
  port: 0, dbPath: ':memory:', allowedOrigins: [ORIGIN, 'https://www.kidev.tec.br'], adminOrigins: [ADMIN_ORIGIN], trustProxy: '',
  smtp: { host: 'h', port: 587, user: 'u', pass: 'p', from: 'noreply@kidev.tec.br' }, notifyTo: 'x@kidev.tec.br',
  adminUsers: '{}', sessionSecret: 's', ipHashSalt: 'salt-de-teste', ...over,
});

export async function start(over = {}, deps = {}) {
  const logs = [];
  const app = makeApp(baseConfig(over), { logSink: (l) => logs.push(l), ...deps });
  const port = await app.listen(0);
  const base = `http://127.0.0.1:${port}`;
  const post = (body, { origin = ORIGIN, headers = {}, raw } = {}) => fetch(`${base}/api/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...headers },
    body: raw ?? JSON.stringify(body),
  });
  return { app, base, post, logs, db: app.db, close: () => app.close() };
}
