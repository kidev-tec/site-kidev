# KIDEV TEC — Site Institucional

Site one-page PT-BR estático (HTML + CSS + JS vendor) da KIDEV TEC — consultoria, marketing e tecnologia em Bertioga/SP. **Sem build step, sem Node no repo** (decisão D1/ADR-001): o que está commitado é o que é servido.

## Como rodar localmente

```bash
python3 -m http.server 8080
# abrir http://localhost:8080
```

## Estrutura

```
index.html          # one-page único (âncoras: início/sobre/serviços/equipe/contato)
assets/css/         # vendor CSS (Bootstrap 5, Font Awesome 5, Swiper, AOS) + style.css
assets/js/          # vendor JS (jQuery, GSAP+ScrollTrigger/SplitText, Swiper, AOS) + main.js
assets/img/         # apenas imagens referenciadas (7 arquivos + favicons)
assets/scss/        # source SCSS do template (manutenção)
tools/checks.py     # gates G1–G8 (stdlib pura)
docs/adr/           # decisões de arquitetura
docs/qa/            # evidências de QA (screenshots)
og-image.png        # 1200×630 para social
```

## Qualidade

- Local: `python3 tools/checks.py` (G1–G8; exit 0 = verde).
- CI (`.github/workflows/ci.yml`): gates + validação HTML + Lighthouse com pisos performance ≥ 85, accessibility ≥ 90, SEO ≥ 95, best-practices ≥ 90 (assertions `error`).
- Orçamentos duros (G5): repo ≤ 6 MB, `assets/img/` ≤ 3 MB, nenhum arquivo > 400 KB. Trocou uma imagem? Comprima offline ANTES do commit (ver ADR-001).

## Decisões-chave

- [ADR-001: perf in-place sem build step](docs/adr/001-perf-sem-build-step.md) — compressão é evento único offline; CI só audita.
- Form: Formspree (action com `PLACEHOLDER_ID` até pendência humana P3).
- og:image em PNG raster (WhatsApp/Facebook não renderizam SVG).

## Pendências humanas

- **P3**: criar conta Formspree e trocar `PLACEHOLDER_ID` em `index.html`.
- **P5**: registrar domínio `kidev.tec.br` (canonical/OG/JSON-LD/sitemap/robots com TODO).
- **P7**: confirmar licença do template Valom (stthemes/Envato).
- **P9**: branch protection em `main` (admin; exigir job `gates`).
- **P10**: habilitar GitHub Pages (admin) para preview de PR por URL.
- **P11**: merges (Ezequias).
