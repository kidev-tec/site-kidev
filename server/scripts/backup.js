#!/usr/bin/env node
// Uso (cron da VM, PH-4): DB_PATH=/data/leads.db node scripts/backup.js /backups
// Gera <dir>/leads-AAAA-MM-DD.db via VACUUM INTO e poda cópias >30 dias. Imprime só nomes/contagem (sem PII).
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { argv, env, stdout, stderr, exit } from 'node:process';
import { openDb } from '../src/db.js';
import { backupTo, pruneBackups } from '../src/backup.js';

const dir = argv[2];
if (!dir || !env.DB_PATH) { stderr.write('uso: DB_PATH=<db> node scripts/backup.js <dir-backup>\n'); exit(2); }
mkdirSync(dir, { recursive: true });
const name = `leads-${new Date().toISOString().slice(0, 10)}.db`;
const dest = join(dir, name);
rmSync(dest, { force: true }); // rerun no mesmo dia substitui a cópia (VACUUM INTO recusa destino existente)
const db = openDb(env.DB_PATH);
backupTo(db, dest);
db.close();
stdout.write(`backup ok: ${name}\npodados: ${pruneBackups(dir).length}\n`);
