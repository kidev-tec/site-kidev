#!/usr/bin/env node
// Uso: node scripts/hash-password.js 'senha' -> imprime 'scrypt:salt:hash' para ADMIN_USERS.
import { hashPassword } from '../src/password.js';
import { stdout, stderr, argv, exit } from 'node:process';

const pw = argv[2];
if (!pw) { stderr.write('uso: node scripts/hash-password.js <senha>\n'); exit(2); }
if (pw.includes(':')) { stderr.write('senha não pode conter ":"\n'); exit(2); }
stdout.write(`${hashPassword(pw)}\n`);
