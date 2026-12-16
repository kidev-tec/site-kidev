# Deploy, backup e LGPD — `server/` (leads KIDEV)

Escopo: FORM-2e. **Nenhum deploy é feito por este repo** (PH-8, Ezequias). Nenhum segredo vive aqui: só nomes em `.env.example`; valores via secret do Dokploy.

## 1. Arquitetura de execução

- 1 container (`server/Dockerfile`, `node:22-slim`, usuário `node`), 1 instância (SQLite single-file).
- Volume persistente em `/data` (`DB_PATH=/data/leads.db`) e `/backups`.
- Health: `GET /health` (HEALTHCHECK do Dockerfile).
- Worker de e-mail e job de retenção rodam in-process (sem cron interno extra).
- Hostname público: `admin.kidev.tec.br` (dashboard em `/admin`, API pública `POST /api/leads`).

## 2. Dokploy

1. Application → Source: repo `kidev-tec/site-kidev`, branch `main`, **Build Path = `server`**, Build Type = Dockerfile (`Dockerfile`).
2. Environment: preencher TODAS as variáveis de `server/.env.example` (ver §5). Nunca commitar valores.
3. Volumes: `leads-data` → `/data`; `leads-backups` → `/backups`.
4. Port: `3000` (interno). Sem domínio público do Dokploy: acesso só via Cloudflare Tunnel (§3).
5. Healthcheck: usar o do Dockerfile. Réplicas: **1** (SQLite). `>1` instância exige Postgres.
6. Deploy = PH-8 (Ezequias), após PRs aprovados e merge humano.

## 3. Cloudflare Tunnel (PH-2)

1. Registrar `kidev.tec.br` e apontar DNS para a Cloudflare.
2. Zero Trust → Tunnels → criar túnel na VM Oracle → Public hostname `admin.kidev.tec.br` → Service `http://<container-dokploy>:3000`.
3. `TRUST_PROXY` no env conforme a topologia (IP real do cliente vem do header do túnel; o `ip_hash` depende disso).
4. Conferir: `curl -fsS https://admin.kidev.tec.br/health` → `{"ok":true}`.

## 4. Backup (PH-4) e restauração

Cópia consistente online com `VACUUM INTO` (seguro com WAL):

```
# cron diário da VM (host), 03:30:
30 3 * * * docker exec <container> node scripts/backup.js /backups
```

- Gera `/backups/leads-AAAA-MM-DD.db`; rerun no mesmo dia substitui a cópia.
- **Retenção LGPD das cópias:** o próprio script apaga `*.db` com mais de **30 dias** (`BACKUP_KEEP_DAYS`). Cópia off-site (se houver) deve seguir o mesmo prazo.
- Output do script não contém PII.

**Teste de restauração (obrigatório, em instância descartável):**

```
cp /backups/leads-AAAA-MM-DD.db /tmp/restore.db
DB_PATH=/tmp/restore.db node -e "import('./src/db.js').then(({openDb})=>{const d=openDb(process.env.DB_PATH);console.log(d.prepare('PRAGMA integrity_check').get(),d.prepare('SELECT count(*) c FROM contact_leads').get())})"
rm /tmp/restore.db
```

Esperado: `integrity_check: 'ok'` e contagem coerente. O teste automatizado `test/backup.test.js` prova o mesmo ciclo (backup → abrir como instância nova → ler → integrity_check).

**Restaurar em produção:** parar o container → substituir `/data/leads.db` (e remover `-wal`/`-shm`) pela cópia → subir.

## 5. Variáveis de ambiente

Nomes em `server/.env.example`. Valores:

| Variável | Origem |
|---|---|
| `SMTP_PASS` | **PH-3** (Ezequias): rotacionar a senha de `noreply@` ANTES de usar; foi colada em chat. Só via secret. |
| `ADMIN_USERS`, `SESSION_SECRET`, `IP_HASH_SALT` | **PH-7** (Rafael): `node scripts/hash-password.js '<senha>'` gera o hash scrypt; `SESSION_SECRET`/`IP_HASH_SALT` = `openssl rand -hex 32`. Valores nunca no repo. |
| `ALLOWED_ORIGINS` | domínios do SITE público (CORS de `POST /api/leads`); previews de PR só se **PH-6** decidir. **Não** autoriza o painel. |
| `ADMIN_ORIGINS` | origem(ns) do PAINEL (`https://admin.kidev.tec.br`, default). Valida `Origin` das mutações (`status`, `resend`, logout). Separada do CORS público: nunca colocar o domínio do site aqui nem o do painel em `ALLOWED_ORIGINS`. |
| `TRUST_PROXY` | `cloudflare` atrás do Tunnel. **Pré-condição**: sem isso o rate limit e o `ip_hash` veem só o IP do proxy. TLS na saída SMTP é **imposto pelo código** (`src/mailer.js`): `SMTP_PORT=465` = TLS implícito; qualquer outra porta (587) = STARTTLS obrigatório, sem downgrade para texto puro; certificado sempre validado. |
| `DB_PATH` | `/data/leads.db` |

## 6. Retenção LGPD (AC-17)

- Job diário in-process (`src/retention.js`): roda no boot e a cada 24h; apaga leads com `created_at` **> 12 meses** e `status ∈ {NEW, LOST, SPAM}` (AC-17). Borda de calendário: o limite é "mesmo dia/hora de 12 meses atrás", com clamp ao último dia do mês (29/02/2024 → 28/02/2023).
- **Ciclo de vida por status (política operacional, a validar em PH-5):**

| Status | Expira sozinho? | Regra |
|---|---|---|
| `NEW`, `LOST`, `SPAM` | sim, 12 meses | job diário |
| `CONTACTED`, `QUALIFIED` | **não** | contato em andamento: o operador DEVE promover a `WON`, marcar `LOST` ou eliminar via `erase-lead.js` ao encerrar; revisão manual trimestral dos que passam de 12 meses |
| `WON` | **não** | mantido pelo prazo contratual; ao fim dele, eliminar por `erase-lead.js` |

- **Cópias:** backups `VACUUM INTO` seguem poda de 30 dias (§4). Notificações SMTP (e-mail com o conteúdo do lead enviado a `LEADS_NOTIFY_TO`) vivem na caixa de entrada da equipe e **não** são alcançadas pelo job: eliminar manualmente ao atender pedido do titular ou ao expirar o prazo.
- **Base antiabuso:** só o `ip_hash` (HMAC, IP cru nunca armazenado) cobre o legítimo interesse (Art. 7º, IX); acompanha a linha do lead e some com ela.
- O aviso público (`index.html`) afirma "até 12 meses **para contatos sem andamento**" e remete a `comercial@kidev.tec.br` para os demais. **PH-5 (jurídico) continua pendente: o texto é proposta, não validado.**
- Falha do job é logada (`id:"retention"`, sem PII) e não derruba o serviço.

## 7. Runbook — direito de eliminação/acesso do titular

Fluxo: pedido chega em `comercial@kidev.tec.br` → validar identidade do solicitante → executar **por script (nunca por UI)** → responder ao titular.

```
# 1) dry-run (só conta; não apaga):
docker exec <container> sh -c 'DB_PATH=/data/leads.db node scripts/erase-lead.js --email titular@exemplo.com'
# 2) apagar de fato:
docker exec <container> sh -c 'DB_PATH=/data/leads.db node scripts/erase-lead.js --email titular@exemplo.com --yes'
# alternativa por id (visto no detalhe do dashboard):
... node scripts/erase-lead.js --id <id> --yes
```

- Output imprime só a contagem (sem PII). Não registrar o e-mail do titular em logs/tickets além do necessário.
- **Backups:** a eliminação NÃO alcança cópias já geradas; elas expiram em ≤ 30 dias pela poda. Se o titular exigir eliminação imediata das cópias, apagar manualmente os `/backups/*.db` afetados (ou restaurar-sem-o-titular → regerar).
- Acesso (cópia dos dados): consultar o detalhe do lead no dashboard (admin autenticado) e enviar ao titular por canal verificado.
- Aviso de privacidade (Anexo A da SPEC) validado juridicamente: **PH-5**.

## 8. Pendências humanas

| ID | Dono | Ação |
|---|---|---|
| PH-1 | — | CANCELADO (addendum v1.0.1: backend vive em `site-kidev/server`) |
| PH-2 | Rafael/Ezequias | Registrar `kidev.tec.br` + DNS `admin.` + Cloudflare Tunnel |
| PH-3 | Ezequias | Rotacionar senha SMTP de `noreply@` e entregar via secret do Dokploy |
| PH-4 | Rafael | Cron de backup do SQLite na VM (§4) |
| PH-5 | Rafael/jurídico | Validar aviso de privacidade |
| PH-6 | Rafael | Decidir se previews de PR do site entram em `ALLOWED_ORIGINS` |
| PH-7 | Rafael | Gerar hashes scrypt e `SESSION_SECRET`/`IP_HASH_SALT` |
| PH-8 | Ezequias | Merges e deploy |
