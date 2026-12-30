export const RETENTION_MONTHS = 12;
export const RETENTION_STATUSES = ['NEW', 'LOST', 'SPAM']; // WON/CONTACTED/QUALIFIED ficam (SPEC D9)
const DAY_MS = 24 * 3600_000;

// Limite de retenção: now - 12 meses (UTC). created_at é ISO-8601 UTC, comparável como texto.
export function cutoff(now) {
  const d = new Date(now.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1); // evita overflow (29/02 → 01/03): clamp ao último dia do mês-alvo
  d.setUTCMonth(d.getUTCMonth() - RETENTION_MONTHS);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

// Job diário LGPD (AC-17). Relógio e timers injetáveis. Roda 1x no start e depois a cada 24h.
// ponytail: in-process, 1 instância. Upgrade: cron externo se houver >1 instância.
export function makeRetention({ db, now = () => new Date(), setInterval: setIv = setInterval, clearInterval: clearIv = clearInterval, onError = () => {}, intervalMs = DAY_MS }) {
  const del = db.prepare(`DELETE FROM contact_leads WHERE created_at < ? AND status IN (${RETENTION_STATUSES.map(() => '?').join(',')})`);
  let handle = null;

  const run = () => Number(del.run(cutoff(now()), ...RETENTION_STATUSES).changes);

  function tick() {
    try { return run(); } catch (e) { onError(e); return 0; }
  }

  return {
    run, tick,
    start() { tick(); handle = setIv(tick, intervalMs); },
    stop() { if (handle !== null) { clearIv(handle); handle = null; } },
  };
}
