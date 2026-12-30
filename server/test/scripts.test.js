import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, existsSync, rmSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from '../src/db.js';

const script = (n) => fileURLToPath(new URL(`../scripts/${n}`, import.meta.url));
const run = (n, args, env = {}) => spawnSync(process.execPath, [script(n), ...args], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });

function mkdb() {
  const dir = mkdtempSync(join(tmpdir(), 'kidev-sc-'));
  const path = join(dir, 'live.db');
  const db = openDb(path);
  const ins = db.prepare("INSERT INTO contact_leads (id,nome,email,servico,mensagem,origem,ip_hash) VALUES (?,?,?,?,?,?,?)");
  ins.run('a', 'Maria', 'maria@e.com', 's', 'm', 'o', 'h');
  ins.run('b', 'Maria 2', 'maria@e.com', 's', 'm', 'o', 'h');
  ins.run('c', 'João', 'joao@e.com', 's', 'm', 'o', 'h');
  db.close();
  return { dir, path };
}
const count = (path) => { const d = openDb(path); const n = d.prepare('SELECT count(*) c FROM contact_leads').get().c; d.close(); return n; };

test('erase-lead --email: sem --yes só lista (dry-run); com --yes apaga todos do titular e imprime só contagem', () => {
  const { dir, path } = mkdb();
  const dry = run('erase-lead.js', ['--email', 'maria@e.com'], { DB_PATH: path });
  assert.equal(dry.status, 0);
  assert.match(dry.stdout, /dry-run: 2 lead\(s\)/);
  assert.equal(count(path), 3);
  const real = run('erase-lead.js', ['--email', 'MARIA@e.com', '--yes'], { DB_PATH: path });
  assert.equal(real.status, 0);
  assert.match(real.stdout, /apagados: 2/);
  assert.equal(real.stdout.includes('maria@e.com'), false); // sem PII no output
  assert.equal(count(path), 1);
  rmSync(dir, { recursive: true });
});

test('erase-lead --id apaga um lead; inexistente = 0', () => {
  const { dir, path } = mkdb();
  assert.match(run('erase-lead.js', ['--id', 'c', '--yes'], { DB_PATH: path }).stdout, /apagados: 1/);
  assert.match(run('erase-lead.js', ['--id', 'zzz', '--yes'], { DB_PATH: path }).stdout, /apagados: 0/);
  assert.equal(count(path), 2);
  rmSync(dir, { recursive: true });
});

test('erase-lead: uso inválido / sem DB_PATH => exit 2', () => {
  const { dir, path } = mkdb();
  assert.equal(run('erase-lead.js', [], { DB_PATH: path }).status, 2);
  assert.equal(run('erase-lead.js', ['--email', 'x'], {}).status, 2);
  assert.equal(count(path), 3);
  rmSync(dir, { recursive: true });
});

test('backup.js: gera cópia datada, poda antigas, não imprime PII; sem args => exit 2', () => {
  const { dir, path } = mkdb();
  const out = join(dir, 'bk');
  const old = join(out, 'leads-2020-01-01.db');
  assert.equal(run('backup.js', [out], { DB_PATH: path }).status, 0);
  writeFileSync(old, 'x'); utimesSync(old, new Date('2020-01-01'), new Date('2020-01-01'));
  const r = run('backup.js', [out], { DB_PATH: path });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /backup ok: leads-\d{4}-\d{2}-\d{2}\.db/);
  assert.match(r.stdout, /podados: 1/);
  assert.equal(existsSync(old), false);
  assert.equal(r.stdout.includes('maria'), false);
  assert.equal(run('backup.js', [], { DB_PATH: path }).status, 2);
  assert.equal(run('backup.js', [out], {}).status, 2);
  rmSync(dir, { recursive: true });
});
