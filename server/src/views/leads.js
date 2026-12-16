// Views server-rendered do dashboard. Pura (sem I/O). Todo dado dinâmico passa por esc().
// ponytail: template strings, sem engine; upgrade = engine se passar de ~5 telas.
export const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'WON', 'LOST', 'SPAM'];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const layout = (title, body) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(title)} — KIDEV Admin</title>
<link rel="stylesheet" href="/admin/admin.css">
</head>
<body>
<header><a href="/admin/leads">KIDEV Admin</a></header>
<main id="conteudo">
${body}
</main>
</body>
</html>
`;

const options = (selected) => STATUSES.map((s) => `<option value="${s}"${s === selected ? ' selected' : ''}>${s}</option>`).join('');

const pageLink = (status, page, label) => `<a href="/admin/leads?${status ? `status=${esc(status)}&amp;` : ''}page=${page}">${label}</a>`;

export function listPage({ leads, status, page, pages, total, csrf }) {
  const rows = leads.map((l) => `<tr>
<td><a href="/admin/leads/${esc(l.id)}">${esc(l.nome)}</a></td>
<td>${esc(l.email)}</td>
<td>${esc(l.servico)}</td>
<td>${esc(l.status)}</td>
<td>${esc(l.email_status)}</td>
<td><time datetime="${esc(l.created_at)}">${esc(l.created_at)}</time></td>
</tr>`).join('\n');
  const table = leads.length
    ? `<table>
<caption>${esc(total)} lead(s)</caption>
<thead><tr><th scope="col">Nome</th><th scope="col">E-mail</th><th scope="col">Serviço</th><th scope="col">Status</th><th scope="col">Notificação</th><th scope="col">Recebido</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>`
    : '<p class="vazio">Nenhum lead encontrado.</p>';
  const prev = page > 1 ? pageLink(status, page - 1, 'Anterior') : '<span class="off">Anterior</span>';
  const next = page < pages ? pageLink(status, page + 1, 'Próxima') : '<span class="off">Próxima</span>';
  return layout('Leads', `<h1>Leads</h1>
<form method="get" action="/admin/leads" class="filtro">
<label for="status">Status</label>
<select id="status" name="status"><option value="">Todos</option>${options(status)}</select>
<button type="submit">Filtrar</button>
</form>
${table}
<nav aria-label="Paginação">${prev} <span>Página ${esc(page)} de ${esc(pages)}</span> ${next}</nav>
<p id="erro" role="alert" hidden></p>
<button type="button" id="sair" data-csrf="${esc(csrf)}">Sair</button>
<script src="/admin/login.js"></script>`);
}

export function detailPage({ lead: l, csrf }) {
  const resend = l.email_status === 'FAILED'
    ? `<form method="post" action="/admin/leads/${esc(l.id)}/resend">
<input type="hidden" name="_csrf" value="${esc(csrf)}">
<button type="submit">Reenviar notificação</button>
</form>`
    : '';
  return layout(l.nome, `<p><a href="/admin/leads">&larr; Leads</a></p>
<h1>${esc(l.nome)}</h1>
<dl>
<dt>E-mail</dt><dd>${esc(l.email)}</dd>
<dt>Serviço</dt><dd>${esc(l.servico)}</dd>
<dt>Origem</dt><dd>${esc(l.origem)}</dd>
<dt>Mensagem</dt><dd class="msg">${esc(l.mensagem)}</dd>
<dt>Status</dt><dd>${esc(l.status)}</dd>
<dt>Notificação</dt><dd>${esc(l.email_status)} (${esc(l.email_attempts)} tentativa(s))${l.email_last_error ? ` — ${esc(l.email_last_error)}` : ''}</dd>
<dt>Recebido</dt><dd><time datetime="${esc(l.created_at)}">${esc(l.created_at)}</time></dd>
<dt>Atualizado</dt><dd><time datetime="${esc(l.updated_at)}">${esc(l.updated_at)}</time></dd>
</dl>
<form method="post" action="/admin/leads/${esc(l.id)}/status">
<input type="hidden" name="_csrf" value="${esc(csrf)}">
<label for="novo-status">Alterar status</label>
<select id="novo-status" name="status">${options(l.status)}</select>
<button type="submit">Salvar</button>
</form>
${resend}`);
}

export const loginPage = () => layout('Entrar', `<h1>Entrar</h1>
<form id="login" method="post" action="/api/admin/login">
<label for="email">E-mail</label>
<input id="email" name="email" type="email" autocomplete="username" required>
<label for="password">Senha</label>
<input id="password" name="password" type="password" autocomplete="current-password" required>
<button type="submit">Entrar</button>
<p id="erro" role="alert" hidden></p>
</form>
<script src="/admin/login.js"></script>`);

export const errorPage = ({ code, message }) => layout(`Erro ${code}`, `<h1>${esc(code)}</h1>
<p role="alert">${esc(message)}</p>
<p><a href="/admin/leads">Voltar aos leads</a></p>`);
