#!/usr/bin/env node
// Runbook LGPD (direito de eliminação): DELETE por script, NUNCA por UI.
// Uso: DB_PATH=<db> node scripts/erase-lead.js (--email <email> | --id <id>) [--yes]
// Sem --yes = dry-run (só conta). Output sem PII: apenas contagem.
import { argv, env, stdout, stderr, exit } from 'node:process';
import { openDb } from '../src/db.js';

const args = argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const email = opt('--email');
const id = opt('--id');
if (!env.DB_PATH || (!email && !id)) { stderr.write('uso: DB_PATH=<db> node scripts/erase-lead.js (--email <email> | --id <id>) [--yes]\n'); exit(2); }

const [where, val] = email ? ['lower(email) = lower(?)', email] : ['id = ?', id];
const db = openDb(env.DB_PATH);
if (args.includes('--yes')) {
  stdout.write(`apagados: ${db.prepare(`DELETE FROM contact_leads WHERE ${where}`).run(val).changes}\n`);
} else {
  stdout.write(`dry-run: ${db.prepare(`SELECT count(*) c FROM contact_leads WHERE ${where}`).get(val).c} lead(s); use --yes para apagar\n`);
}
db.close();
