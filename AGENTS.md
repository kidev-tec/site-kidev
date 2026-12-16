# AGENTS.md — site-kidev (site institucional Kidev)

> Lido por Hermes, Claude Code, Codex, Cursor. Sem segredos.

## O que é
Site estático institucional (HTML/JS/CSS puros) + `server/` Node (leads). Sem build: arquivos servidos como estão.

## Comandos
```bash
python3 tools/checks.py     # gates locais (tamanhos, links, metadados)
python3 tools/serve.py 8080 # serve estático (gzip, fiel a CDN)
```
CI: jobs `gates`, `html`, `lighthouse` (pisos: perf ≥85, a11y ≥90, SEO ≥95, BP ≥90).

## Convenções
- Fluxo: `feat/*` → PR base `staging` → `main`. Nunca push direto.
- Commits assinados (`-S`), Conventional Commits.
- Restrições de peso: arquivo ≤ 400 KB, `assets/img` ≤ 3 MB, repo ≤ 6 MB (ADR-001); imagens comprimidas offline.
- PR: checklist de gates + screenshots desktop/390×844 quando visual.
- `server/**`: regras do próprio server (ver `server/`).

## NÃO fazer
- Não commitar `.env`, tokens, chaves.
- Não editar `.github/workflows/ci.yml` sem card próprio (hotspot: pilha de PRs form-2).
- Não baixar pisos do Lighthouse; não excluir arquivo do repo para passar gate.
- Não escolher LICENSE (decisão humana).
