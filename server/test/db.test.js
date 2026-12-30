import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';

test('migração cria contact_leads + índices e é idempotente (SPEC §4)', () => {
  const db = openDb(':memory:');
  openDb(':memory:'); // outra instância não interfere
  const names = db.prepare("SELECT name FROM sqlite_master WHERE name IN ('contact_leads','idx_leads_status_created','idx_leads_email_pending') ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(names, ['contact_leads', 'idx_leads_email_pending', 'idx_leads_status_created']);
  // 2ª passada sobre o MESMO db não falha
  db.exec('DROP TABLE IF EXISTS _noop');
  const { migrate } = db;
  assert.doesNotThrow(() => migrate());
  assert.doesNotThrow(() => migrate());
});

test('defaults e CHECKs do schema', () => {
  const db = openDb(':memory:');
  db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES ('1','n','e','s','m','o','h')").run();
  const r = db.prepare('SELECT * FROM contact_leads').get();
  assert.equal(r.status, 'NEW');
  assert.equal(r.email_status, 'PENDING');
  assert.equal(r.email_attempts, 0);
  assert.match(r.created_at, /^\d{4}-\d\d-\d\dT/);
  assert.throws(() => db.prepare("UPDATE contact_leads SET status='X'").run());
  assert.throws(() => db.prepare("UPDATE contact_leads SET email_status='X'").run());
});

test('WAL ligado em DB de arquivo', async () => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'kidev-')), 'x.db'));
  assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
});
