import { modules } from './modules.js';
import { formOf } from './modules.js';
import { loginPage, errorPage } from './views/leads.js';
import { readFileSync } from 'node:fs';

// Montagem do /admin: páginas HTML, guard HTML (302 sem sessão), CSRF por form/header, CSP estrita.
// Reusa auth.valid + sessions (2c); não altera o guard JSON da API.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const SEC = { 'cache-control': 'no-store', 'content-security-policy': CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const asset = (name) => readFileSync(new URL(`./assets/${name}`, import.meta.url), 'utf8');
const CSS = asset('admin.css');
const JS = asset('login.js');

const cookieOf = (req, name) => {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
};

export function mountAdmin({ router, db, config, now = () => new Date(), sessions, auth }) {
  const secure = (out) => ({ ...out, headers: { ...SEC, ...out.headers } });
  const html = (status, text) => secure({ status, text, headers: { 'content-type': 'text/html; charset=utf-8' } });
  const redirect = () => secure({ status: 302, headers: { location: '/admin/login' }, text: '' });

  // HTML guard: 302 sem sessão; mutações exigem Origin allowlist + CSRF (header ou campo _csrf).
  const guard = (handler, { mutating = false } = {}) => async (ctx) => {
    const { req } = ctx;
    const token = cookieOf(req, 'session');
    const session = auth.valid(token);
    if (!session) return redirect();
    const csrf = () => sessions.csrfFor(token);
    if (mutating) {
      const origin = req.headers.origin;
      if (!origin || !config.allowedOrigins.includes(origin)) return html(403, errorPage({ code: 403, message: 'Origem não permitida.' }));
      const form = await formOf(req);
      if (form === null) return html(413, errorPage({ code: 413, message: 'Requisição grande demais.' }));
      req.form = form;
      if ((req.headers['x-csrf-token'] ?? form._csrf) !== csrf()) return html(403, errorPage({ code: 403, message: 'Token CSRF inválido.' }));
    }
    const out = await handler({ ...ctx, session, csrf });
    return secure({ ...out, headers: { 'content-type': 'text/html; charset=utf-8', ...out.headers } });
  };

  const route = (method, path, fn, opts) => router.add(method, path, guard(fn, opts));
  router.add('GET', '/admin/login', async () => html(200, loginPage()));
  router.add('GET', '/admin/admin.css', async () => secure({ status: 200, text: CSS, headers: { 'content-type': 'text/css; charset=utf-8' } }));
  router.add('GET', '/admin/login.js', async () => secure({ status: 200, text: JS, headers: { 'content-type': 'text/javascript; charset=utf-8' } }));
  route('GET', '/admin', async () => ({ status: 302, headers: { location: modules[0].path }, text: '' }));
  for (const m of modules) {
    const h = m.handler({ db, now });
    route('GET', m.path, h.list);
    route('GET', `${m.path}/:id`, h.detail);
    route('POST', `${m.path}/:id/status`, h.status, { mutating: true });
    route('POST', `${m.path}/:id/resend`, h.resend, { mutating: true });
  }
}
