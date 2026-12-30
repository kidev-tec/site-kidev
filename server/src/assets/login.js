// Sem inline script (CSP script-src 'self'). Login/logout via JSON + CSRF em memória/data-attr.
const post = (url, body, headers = {}) => fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
const form = document.getElementById('login');
if (form) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const erro = document.getElementById('erro');
    const r = await post('/api/admin/login', { email: form.email.value, password: form.password.value });
    if (r.ok) { location.href = '/admin/leads'; return; }
    erro.textContent = r.status === 429 ? 'Muitas tentativas. Aguarde alguns minutos.' : 'Credenciais inválidas.';
    erro.hidden = false;
  });
}
const sair = document.getElementById('sair');
if (sair) {
  sair.addEventListener('click', async () => {
    await post('/api/admin/logout', null, { 'x-csrf-token': sair.dataset.csrf });
    location.href = '/admin/login';
  });
}
