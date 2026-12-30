import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync, writeFileSync, utimesSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../src/db.js';
import { backupTo, pruneBackups, BACKUP_KEEP_DAYS } from '../src/backup.js';

const tmp = () => mkdtempSync(join(tmpdir(), 'kidev-bk-'));
const seed = (db) => db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES ('a','Maria','m@e.com','s','msg','o','h')").run();

test('backupTo: VACUUM INTO gera cópia consistente e RESTAURÁVEL em instância descartável', () => {
  const dir = tmp();
  const dbPath = join(dir, 'live.db');
  const db = openDb(dbPath);
  seed(db);
  const dest = join(dir, 'bk.db');
  backupTo(db, dest);
  db.close();
  // restauração real: abre a cópia como instância nova via openDb (migração idempotente) e lê o dado
  const restored = openDb(dest);
  assert.equal(restored.prepare('SELECT nome FROM contact_leads WHERE id=?').get('a').nome, 'Maria');
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  restored.close();
  rmSync(dir, { recursive: true });
});

test('backupTo: recusa sobrescrever destino existente (VACUUM INTO falha) e aspas no caminho são seguras', () => {
  const dir = tmp();
  const db = openDb(join(dir, 'live.db'));
  const dest = join(dir, "o'brien.db");
  backupTo(db, dest);
  assert.ok(existsSync(dest));
  assert.throws(() => backupTo(db, dest));
  db.close();
  rmSync(dir, { recursive: true });
});

test('pruneBackups: remove .db com mais de N dias (LGPD vale p/ cópias); preserva recentes e não-.db', () => {
  const dir = tmp();
  const now = new Date('2026-12-16T03:00:00.000Z');
  const mk = (name, daysAgo) => { const p = join(dir, name); writeFileSync(p, 'x'); const t = new Date(now.getTime() - daysAgo * 86400_000); utimesSync(p, t, t); };
  mk('old.db', BACKUP_KEEP_DAYS + 1);
  mk('edge.db', BACKUP_KEEP_DAYS);
  mk('new.db', 1);
  mk('notes.txt', 999);
  assert.deepEqual(pruneBackups(dir, now).sort(), ['old.db']);
  assert.deepEqual(readdirSync(dir).sort(), ['edge.db', 'new.db', 'notes.txt']);
  rmSync(dir, { recursive: true });
});

test('BACKUP_KEEP_DAYS = 30', () => assert.equal(BACKUP_KEEP_DAYS, 30));

test('backupTo aceita DatabaseSync cru (sem openDb)', () => {
  const dir = tmp();
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE t(x)');
  backupTo(raw, join(dir, 'raw.db'));
  assert.ok(existsSync(join(dir, 'raw.db')));
  rmSync(dir, { recursive: true });
});
