#!/usr/bin/env python3
"""Gates G1–G11 do site KIDEV TEC (SPEC-v2). stdlib pura. Exit 0 = verde."""
import json, os, re, sys
from html.parser import HTMLParser

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAILURES = []

def fail(gate, msg):
    FAILURES.append(f"[{gate}] {msg}")

def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()

# ---------- coleta ----------
html = read("index.html")

class P(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids, self.hrefs, self.srcs, self.attrs, self.imgs, self.h1, self.mains = [], [], [], [], [], 0, 0
        self.in_main = False
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "main": self.in_main = True; self.mains += 1
        if "id" in a: self.ids.append(a["id"])
        if tag == "a" and "href" in a: self.hrefs.append(a["href"])
        if "src" in a: self.srcs.append(a["src"])
        if "data-background" in a: self.srcs.append(a["data-background"])
        if tag == "h1": self.h1 += 1
        if tag == "img":
            self.imgs.append({**a, "_in_main": self.in_main})
        self.attrs.append((tag, a))
    def handle_endtag(self, tag):
        if tag == "main": self.in_main = False

p = P(); p.feed(html)

# ---------- G1 branding (index.html + assets/, texto; README/docs/.github fora) ----------
pat = re.compile(r"valom|stthemes|founder@", re.I)
hits = []
if pat.search(html): hits.append("index.html")
for dirpath, _, files in os.walk(os.path.join(ROOT, "assets")):
    for fn in files:
        fp = os.path.join(dirpath, fn)
        try:
            if os.path.getsize(fp) > 300_000: continue
            with open(fp, encoding="utf-8", errors="ignore") as f:
                if pat.search(f.read()): hits.append(os.path.relpath(fp, ROOT))
        except OSError: pass
if hits: fail("G1", "branding residual em: " + ", ".join(hits))

# ---------- G2 navegação ----------
for h in p.hrefs:
    if re.match(r"^[a-zA-Z0-9._-]+\.html", h): fail("G2", f"href .html relativo: {h}")
    if h == "": fail("G2", "href vazio")
    if "javascript:void(0)" in h: fail("G2", f"javascript:void(0): {h}")
ids = set(p.ids)
for h in p.hrefs:
    if h.startswith("#") and len(h) > 1 and h[1:] not in ids:
        fail("G2", f"âncora sem alvo: {h}")

# ---------- G3 estrutura ----------
dup = {i for i in p.ids if p.ids.count(i) > 1}
if dup: fail("G3", f"ids duplicados: {sorted(dup)}")
if p.h1 != 1: fail("G3", f"<h1> count = {p.h1} (esperado 1)")
for img in p.imgs:
    for k in ("alt", "width", "height"):
        if k not in img: fail("G3", f"<img src={img.get('src')}> sem {k}")

# ---------- G4 referências ----------
for ref in p.srcs + [a["href"] for t, a in p.attrs if t == "link" and "href" in a and not a["href"].startswith(("http", "#", "mailto", "tel"))]:
    if re.match(r"^(https?:|//|#|mailto:|tel:|data:)", ref): continue
    if not os.path.isfile(os.path.join(ROOT, ref)): fail("G4", f"referência quebrada: {ref}")

# ---------- G5 peso ----------
total = 0; img_dir = 0
for dirpath, _, files in os.walk(ROOT):
    if os.sep + ".git" + os.sep in dirpath + os.sep: continue
    if os.path.join(ROOT, "server") + os.sep in dirpath + os.sep: continue  # ADDENDUM v1.0.1: G5 = raiz estatica; server/ tem orcamento proprio
    for fn in files:
        fp = os.path.join(dirpath, fn); sz = os.path.getsize(fp)
        total += sz
        if sz > 400_000: fail("G5", f"arquivo > 400KB: {os.path.relpath(fp, ROOT)} ({sz} B)")
        if fp.startswith(os.path.join(ROOT, "assets", "img") + os.sep): img_dir += sz
if total > 6_000_000: fail("G5", f"repo {total} B > 6MB")
if img_dir > 3_000_000: fail("G5", f"assets/img {img_dir} B > 3MB")

# ---------- G6 a11y/SEO estático ----------
skip = re.search(r'class="skip-link"[^>]*href="#([^"]+)"', html)
if not skip: fail("G6", "skip link ausente")
elif skip.group(1) not in ids: fail("G6", f"skip link aponta #{skip.group(1)} sem id")
for m in ("og:image", "twitter:image"):
    mm = re.search(rf'{m}" content="([^"]+)"', html)
    if not mm or not mm.group(1).endswith(".png"): fail("G6", f"{m} não termina .png: {mm and mm.group(1)}")
ld = re.search(r'<script type="application/ld\+json">(.*?)</script>', html, re.S)
if not ld: fail("G6", "JSON-LD ausente")
else:
    try:
        d = json.loads(ld.group(1))
        if d.get("@type") != "LocalBusiness": fail("G6", f"JSON-LD @type = {d.get('@type')}")
        if not d.get("name"): fail("G6", "JSON-LD sem name")
        if d.get("address", {}).get("addressLocality") != "Bertioga": fail("G6", "JSON-LD addressLocality != Bertioga")
    except json.JSONDecodeError as e: fail("G6", f"JSON-LD não parseia: {e}")
for img in p.imgs:
    if img["_in_main"] and img.get("loading") != "lazy":
        fail("G6", f"<img> em <main> sem loading=lazy: {img.get('src')}")

# ---------- G7 maps ----------
for dirpath, _, files in os.walk(os.path.join(ROOT, "assets")):
    for fn in files:
        if fn.endswith(".map"): fail("G7", "arquivo .map: " + os.path.relpath(os.path.join(dirpath, fn), ROOT))
        if fn.endswith((".css", ".js")):
            t = open(os.path.join(dirpath, fn), encoding="utf-8", errors="ignore").read()
            if "sourceMappingURL" in t: fail("G7", f"sourceMappingURL em {os.path.relpath(os.path.join(dirpath, fn), ROOT)}")

# ---------- G8 motion/focus ----------
js = read("assets", "js", "main.js")
css = read("assets", "css", "style.css")
if "prefers-reduced-motion" not in js: fail("G8", "main.js sem prefers-reduced-motion")
if ":focus-visible" not in css: fail("G8", "style.css sem :focus-visible")
if "@media (prefers-reduced-motion: reduce)" not in css: fail("G8", "style.css sem media reduced-motion")

# ---------- G9 revisão institucional P0 ----------
for term in ("marketing", "placeholder_id", "rio da praia"):
    if term in html.lower(): fail("G9", f"conteúdo legado: {term}")
for term in ("Atendimento em todo o Brasil", "Consultoria estratégica", "Tecnologia e IA",
             "Preciso de orientação", "Produtos e projetos", "Conte o que sua empresa precisa"):
    if term not in html: fail("G9", f"texto obrigatório ausente: {term}")
section_ids = [a.get("id") for t, a in p.attrs if t == "section"]
if section_ids != ["inicio", "servicos", "produtos", "sobre", "equipe"]:
    fail("G9", f"ordem das seções inválida: {section_ids}")
for area in ("Consultoria estratégica", "Tecnologia e IA"):
    if html.count(f'data-interest="{area}"') != 2:
        fail("G9", f"CTAs de interesse incorretos: {area}")
for url in ("https://agenva.app.br/", "https://pianolouvorja.com.br/", "https://github.com/Piano-Louvor-JA", "https://wa.me/5513997870601"):
    if url not in p.hrefs: fail("G9", f"link ausente: {url}")
if "encodeURIComponent(message)" not in html or 'id="consulta-whatsapp"' not in html:
    fail("G9", "fallback de WhatsApp ausente")
if ld:
    try:
        address = json.loads(ld.group(1)).get("address", {})
        if any(k in address for k in ("streetAddress", "postalCode")): fail("G9", "endereço público detalhado")
    except json.JSONDecodeError: pass

# ---------- G10 form de contato (SPEC-FORM-1 D10) ----------
if "formspree" in html.lower() or "formspree" in read("assets", "js", "consulta-form.js").lower():
    fail("G10", "resquício Formspree")
if 'data-endpoint="https://admin.kidev.tec.br/api/leads"' not in html:
    fail("G10", "data-endpoint do form ausente/divergente")
if 'assets/js/consulta-form.js' not in html or 'aria-live="polite"' not in html or 'id="consulta-status"' not in html:
    fail("G10", "script do form ou região aria-live ausente")
if "new FormData" in html or "res.status === 201" not in read("assets", "js", "consulta-form.js"):
    fail("G10", "envio deve ser JSON e sucesso só com 201")
if html.find("consulta-privacidade") < html.find('aria-label="Enviar mensagem"'):
    fail("G10", "aviso de privacidade deve ficar abaixo do botão")

priv = html[html.find('id="consulta-privacidade"'):][:900]
if "até 12 meses" in priv and "sem andamento" not in priv:
    fail("G10", "aviso promete 12 meses sem a exceção de contatos em andamento (retenção real: NEW/LOST/SPAM)")
if "7º, V" not in priv or "7º, IX" not in priv or "comercial@kidev.tec.br" not in priv:
    fail("G10", "aviso sem base legal (V/IX) ou canal do titular")

# ---------- G11 llms.txt (SEO/GEO para agentes) ----------
llm_path = os.path.join(ROOT, "llms.txt")
if not os.path.isfile(llm_path):
    fail("G11", "llms.txt ausente na raiz")
else:
    llm = read("llms.txt")
    if len(llm.encode("utf-8")) < 200: fail("G11", "llms.txt vazio ou curto (<200B)")
    if not llm.startswith("# KIDEV TEC"): fail("G11", "llms.txt: 1ª linha deve ser '# KIDEV TEC'")
    for needle in ("Serviços", "Palavras-chave", "Contato:"):
        if needle not in llm: fail("G11", f"llms.txt sem seção/campo: {needle}")
    if not re.search(r"https://\S+", llm): fail("G11", "llms.txt sem link https")
    if not any(a.get("rel") == "llms.txt" and a.get("href") and os.path.isfile(os.path.join(ROOT, a["href"]))
               for t, a in p.attrs if t == "link"):
        fail("G11", 'index.html sem <link rel="llms.txt"> resolvendo para arquivo')

# ---------- relatório ----------
if FAILURES:
    print("FAIL:")
    for f in FAILURES: print(" " + f)
    sys.exit(1)
print(f"OK: G1-G11 verdes. repo={total}B, assets/img={img_dir}B, imgs={len(p.imgs)}, h1={p.h1}")
