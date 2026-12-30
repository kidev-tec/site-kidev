import { listPage, detailPage, errorPage, STATUSES } from './views/leads.js';

// Módulos do dashboard: [{path,title,handler}]. MVP: só `leads` (SPEC-FORM-1 §C: nenhum módulo futuro).
// handler({db, now}) → ctx → resposta; app.js monta guard + rotas.
export const PAGE_SIZE = 25;
const MAX_FORM = 4 * 1024;

const html = (status, body) => ({ status, text: body });

const page = (raw) => {
  const n = Number.parseInt(raw ?? '1', 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
};

// Corpo urlencoded pequeno; null = acima do teto.
export const formOf = async (req) => {
  const raw = await req.readBody(MAX_FORM);
  return raw === null ? null : Object.fromEntries(new URLSearchParams(raw));
};

export function leadsHandler({ db, now }) {
  const count = (status) => (status
    ? db.prepare('SELECT COUNT(*) AS n FROM contact_leads WHERE status = ?').get(status).n
    : db.prepare('SELECT COUNT(*) AS n FROM contact_leads').get().n);
  const rows = db.prepare('SELECT * FROM contact_leads WHERE (? = \'\' OR status = ?) ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?');
  const byId = db.prepare('SELECT * FROM contact_leads WHERE id = ?');
  const setStatus = db.prepare('UPDATE contact_leads SET status = ?, updated_at = ? WHERE id = ?');
  // Atômico (addendum §A): UPDATE condicional, nunca SELECT-then-UPDATE.
  const resend = db.prepare("UPDATE contact_leads SET email_status='PENDING', email_attempts=0, email_next_at=NULL, email_last_error=NULL, updated_at=? WHERE id=? AND email_status='FAILED'");
  const notFound = () => html(404, errorPage({ code: 404, message: 'Lead não encontrado.' }));

  return {
    list({ req, session, csrf }) {
      const q = new URL(req.url, 'http://x').searchParams;
      const status = q.get('status') ?? '';
      if (status && !STATUSES.includes(status)) return html(400, errorPage({ code: 400, message: 'Status inválido.' }));
      const total = count(status);
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const p = Math.min(page(q.get('page')), pages);
      const leads = rows.all(status, status, PAGE_SIZE, (p - 1) * PAGE_SIZE);
      return html(200, listPage({ leads, status, page: p, pages, total, csrf: csrf(session) }));
    },
    detail({ params, csrf, session }) {
      const lead = byId.get(params.id);
      return lead ? html(200, detailPage({ lead, csrf: csrf(session) })) : notFound();
    },
    status({ req, params }) {
      const form = req.form; // sempre lido pelo guard (mutating)
      if (!STATUSES.includes(form.status)) return html(400, errorPage({ code: 400, message: 'Status inválido.' }));
      const r = setStatus.run(form.status, now().toISOString(), params.id);
      return r.changes ? { status: 303, headers: { location: `/admin/leads/${encodeURIComponent(params.id)}` } } : notFound();
    },
    resend({ params }) {
      const r = resend.run(now().toISOString(), params.id);
      if (r.changes) return { status: 303, headers: { location: `/admin/leads/${encodeURIComponent(params.id)}` } };
      return byId.get(params.id) ? html(409, errorPage({ code: 409, message: 'Só leads com notificação FAILED podem ser reenviados.' })) : notFound();
    },
  };
}

export const modules = [{ path: '/admin/leads', title: 'Leads', handler: leadsHandler }];
