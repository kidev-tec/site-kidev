import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const BACKUP_KEEP_DAYS = 30; // LGPD: retenção vale também para cópias (addendum v1.1.0 §A)

// VACUUM INTO: cópia consistente online (WAL ok). Falha se o destino já existe. Caminho escapado ('' em SQL literal).
export function backupTo(db, dest) {
  db.exec(`VACUUM INTO '${dest.replaceAll("'", "''")}'`);
}

// Remove *.db do diretório com mtime > KEEP_DAYS. Retorna nomes removidos.
export function pruneBackups(dir, now = new Date()) {
  const limit = now.getTime() - BACKUP_KEEP_DAYS * 86400_000;
  const gone = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.db')) continue;
    const p = join(dir, name);
    if (statSync(p).mtimeMs < limit) { unlinkSync(p); gone.push(name); }
  }
  return gone;
}
