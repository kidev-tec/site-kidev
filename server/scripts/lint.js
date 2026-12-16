// Lint zero-dependência (YAGNI): sintaxe de todo .js + regras do projeto.
// ponytail: teto = regras abaixo. Upgrade: biome/eslint se o server crescer além de ~700 LOC.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { if (e.name === 'node_modules') continue; const p = join(d, e.name); e.isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); } };
['src', 'test', 'scripts'].forEach(walk);

const rules = [
  [/\bconsole\.\w+\(/, 'console.* proibido (use src/log.js)'],
  [/\bdebugger\b/, 'debugger proibido'],
  [/\beval\(|new Function\(/, 'eval proibido'],
  [/\.only\(|\b(?:test|it|describe)\.only\b/, '.only proibido'],
  [/^[ \t]+$/m, 'whitespace em linha vazia'],
];
let bad = 0;
for (const f of files) {
  const syntax = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (syntax.status !== 0) { bad++; process.stderr.write(`${f}: ${syntax.stderr}\n`); continue; }
  const src = readFileSync(f, 'utf8');
  if (f.startsWith('scripts')) continue;
  for (const [re, msg] of rules) if (re.test(src)) { bad++; process.stderr.write(`${f}: ${msg}\n`); }
}
if (bad) process.exit(1);
process.stdout.write(`lint ok (${files.length} arquivos)\n`);
