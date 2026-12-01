# ADR-001 — Performance in-place, sem build step

**Status**: aceito · **Data**: 2026-11-30 · **Contexto**: SPEC-v2 (kidev-tec/site-kidev)

## Contexto

Repo tinha ~22 MB rastreados: 194 imagens (19,4 MB) com apenas 7 referenciadas, hero PNG de 725 KB, og:image em SVG (não renderiza em WhatsApp/Facebook), sourcemaps publicáveis e CSS órfão de libs já removidas. O site é HTML estático puro (decisão D1): **sem build step, sem Node no repo**.

## Opções

1. **Pipeline de CI com sharp/squoosh transformando imagens** — rejeitada: o artefato deixaria de ser igual à source (drift repo↔produção) e exigiria Node no repo; processamento em CI é um build step de facto.
2. **Não fazer nada** — rejeitada: clone lento, LCP ruim, repo amador.
3. **Compressão única, offline, in-place** — **escolhida**.

## Decisão

A compressão das imagens é um evento único, feito offline pelo autor (ferramenta local, ex. pngquant/squoosh/ImageMagick — detalhe irrelevante), e o resultado entra no commit como source final. O CI **nunca transforma arquivos** — apenas audita orçamentos (gate G5 do `tools/checks.py`): repo ≤ 6 MB, `assets/img/` ≤ 3 MB, nenhum arquivo > 400 KB.

## Consequências

- Repo enxuto e clone rápido; zero pipeline de assets.
- Quem commitar arquivo pesado é barrado pelo G5 no CI.
- Troca de imagem futura = comprimir offline + commit (documentado no README).
