import { DatabaseSync } from 'node:sqlite';

// ponytail: SQLite single-file, 1 instância (dezenas de leads/mês). Upgrade: Postgres se >1 instância ou >100k leads.
// ponytail: node:sqlite é experimental no Node 22 — fixado em engines; upgrade = better-sqlite3.
const DDL = `
CREATE TABLE IF NOT EXISTS contact_leads (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL, email TEXT NOT NULL, servico TEXT NOT NULL, mensagem TEXT NOT NULL,
  origem TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW','CONTACTED','QUALIFIED','WON','LOST','SPAM')),
  email_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (email_status IN ('PENDING','SENT','FAILED')),
  email_attempts INTEGER NOT NULL DEFAULT 0,
  email_next_at TEXT, email_last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_leads_status_created ON contact_leads(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_email_pending ON contact_leads(email_next_at) WHERE email_status='PENDING';
CREATE TABLE IF NOT EXISTS session_revs (
  user TEXT PRIMARY KEY,
  revoked_at TEXT NOT NULL
);
`;

export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL');
  db.migrate = () => db.exec(DDL);
  db.migrate();
  return db;
}
