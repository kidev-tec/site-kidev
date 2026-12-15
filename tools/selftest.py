#!/usr/bin/env python3
"""Self-test AC-2: semeia 1 violação por gate em cópia /tmp; cada gate derruba exit; limpa = exit 0."""
import os, re, shutil, subprocess, sys, tempfile

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def run(root):
    return subprocess.run([sys.executable, os.path.join(root, "tools", "checks.py")],
                          capture_output=True, text=True).returncode

base = tempfile.mkdtemp(prefix="kidev-selftest-")
shutil.copytree(SRC, os.path.join(base, "tree"), ignore=shutil.ignore_patterns(".git"))
TREE = os.path.join(base, "tree")

rc_clean = run(TREE)
print("árvore limpa:", rc_clean)

def seed(mutate, gate):
    t2 = os.path.join(base, "t_" + gate)
    shutil.rmtree(t2, ignore_errors=True)
    shutil.copytree(TREE, t2, ignore=shutil.ignore_patterns(".git"))
    mutate(t2)
    rc = run(t2)
    print(f"{gate}: exit={rc}", "OK" if rc == 1 else "ERRO-Esperava-1")
    return rc == 1

def w(t, p, s):
    open(os.path.join(t, p), "w", encoding="utf-8").write(s)

def r(t, p):
    return open(os.path.join(t, p), encoding="utf-8").read()

results = []
results.append(rc_clean == 0)
# G1: branding residual
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace("KIDEV TEC", "Valom KIDEV TEC", 1)), "G1"))
# G2: href .html relativo
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace('href="#sobre"', 'href="sobre.html"', 1)), "G2"))
# G2b: javascript:void(0)
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace('href="#equipe"', 'href="javascript:void(0)"', 1)), "G2b"))
# G3: img sem width
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace(' width="410" height="420" loading="lazy" decoding="async">', ' loading="lazy" decoding="async">', 1)), "G3"))
# G4: referência quebrada
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace("assets/img/others/about1-1.webp", "assets/img/others/nao-existe.webp", 1)), "G4"))
# G5: arquivo gigante
results.append(seed(lambda t: (lambda f: f.truncate(500_000))(open(os.path.join(t, "assets/img/logo/logo-principal.svg"), "ab")), "G5"))
# G6: og:image não-png
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace("og-image.png", "og-image.svg")), "G6"))
# G7: sourceMappingURL
results.append(seed(lambda t: w(t, "assets/css/style.css", r(t, "assets/css/style.css") + "/*# sourceMappingURL=style.css.map */"), "G7"))
# G8: remove reduced-motion do JS
results.append(seed(lambda t: w(t, "assets/js/main.js", r(t, "assets/js/main.js").replace("prefers-reduced-motion", "no-reduced-motion")), "G8"))

# G9: remove posicionamento nacional e introduz oferta obsoleta
results.append(seed(lambda t: w(t, "index.html", r(t, "index.html").replace("Tecnologia e IA", "Marketing Digital", 1)), "G9"))
shutil.rmtree(base, ignore_errors=True)
ok = all(results)
print("SELF-TEST", "PASS" if ok else "FAIL", f"({sum(results)}/{len(results)})")
sys.exit(0 if ok else 1)
