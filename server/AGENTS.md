# server/ — KIDEV leads backend

Escopo: backend do form de contato (SPEC-FORM-1 + ADDENDUM v1.0.1, vault `gestaoeducacional-enterprise-excellence/`). Raiz do repo = site estático SEM Node/build; **nunca** criar `package.json` na raiz.

## Regras
- Node 22.23.x, `node:http` + `node:sqlite`, zero framework. Única dep runtime: `nodemailer`. Nova dep = decisão explícita.
- TDD: RED→GREEN. Cobertura 100% lines/branches/functions (`npm test` já impõe). Sem excluir arquivo; ignore pontual só com motivo.
- Sem PII em log (só id, método, rota, status, ms). IP nunca cru: `ip_hash = HMAC-SHA256(IP_HASH_SALT, ip)`.
- 500 sempre `{"error":"internal error"}`. Env ausente falha no boot listando NOMES, nunca valores.
- `.env.example` só nomes. Segredos via secret do host; gitleaks no CI cobre o repo todo.
- Commits `-S`. PR → `staging`. Sem merge/deploy (humano).

## Comandos (cd server)
`npm ci --ignore-scripts` · `npm run lint` · `npm test` · `npm start` (exige env do `.env.example`)

## Mapa
`src/env` config · `src/db` SQLite+migração idempotente · `src/router` roteador · `src/leads` POST/OPTIONS `/api/leads` · `src/validate` · `src/ratelimit` · `src/log` · `src/app` http+wiring · `src/main`/`index` boot.
`src/retention` job LGPD diário (AC-17) · `src/backup` VACUUM INTO + poda 30d · `scripts/{backup,erase-lead,hash-password}.js` · `Dockerfile` (context=server/) · `docs/deploy.md` (Dokploy+Tunnel+backup+runbook LGPD+PH-2..8).

## ponytail (tetos)
SQLite single-file/1 instância; rate-limit em memória; `node:sqlite` experimental no Node 22; lint zero-dep (`scripts/lint.js`).
