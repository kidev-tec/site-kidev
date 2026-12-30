export const MAX_ATTEMPTS = 8;
const BASE_MS = 30_000;
const CAP_MS = 6 * 3600_000;

// 30s * 2^(n-1), teto 6h (n = nº da tentativa que acabou de falhar).
export const backoffMs = (n) => Math.min(BASE_MS * 2 ** (n - 1), CAP_MS);

// Erro persistido sem PII: só um código alfanumérico do transport (ex.: ETIMEDOUT), nunca a mensagem.
export const sanitizeError = (e) => (typeof e?.code === 'string' && /^[A-Z0-9_]{1,40}$/i.test(e.code) ? e.code : 'SEND_FAILED');

// Worker in-process: a própria linha do lead é o outbox (SPEC D6). Relógio e timers injetáveis.
export function makeWorker({ db, mailer, now = () => new Date(), setInterval: setIv = setInterval, clearInterval: clearIv = clearInterval, onError = () => {}, intervalMs = 5000 }) {
  const due = db.prepare("SELECT id,nome,email,servico,mensagem FROM contact_leads WHERE email_status='PENDING' AND (email_next_at IS NULL OR email_next_at <= ?) ORDER BY created_at, rowid");
  const markSent = db.prepare("UPDATE contact_leads SET email_status='SENT', email_attempts=email_attempts+1, email_next_at=NULL, email_last_error=NULL, updated_at=? WHERE id=?");
  const markFail = db.prepare('UPDATE contact_leads SET email_status=?, email_attempts=?, email_next_at=?, email_last_error=?, updated_at=? WHERE id=?');
  const attemptsOf = db.prepare('SELECT email_attempts AS n FROM contact_leads WHERE id=?');
  let busy = false;
  let handle = null;

  async function run() {
    const t = now();
    const ts = t.toISOString();
    const leads = due.all(ts);
    for (const lead of leads) {
      try {
        await mailer.send(lead);
        markSent.run(ts, lead.id);
      } catch (e) {
        const n = attemptsOf.get(lead.id).n + 1;
        const failed = n >= MAX_ATTEMPTS;
        markFail.run(failed ? 'FAILED' : 'PENDING', n, failed ? null : new Date(t.getTime() + backoffMs(n)).toISOString(), sanitizeError(e), ts, lead.id);
      }
    }
    return leads.length;
  }

  async function tick() {
    if (busy) return 0;
    busy = true;
    let n = 0;
    try { n = await run(); } catch (e) { onError(e); }
    busy = false;
    return n;
  }

  return {
    tick,
    start() { handle = setIv(tick, intervalMs); },
    stop() { if (handle !== null) { clearIv(handle); handle = null; } },
  };
}
