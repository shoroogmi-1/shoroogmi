#!/usr/bin/env python3
"""يصنع ملف PDF لكل مقال (عربي وإنجليزي) من صفحته المبنية: assets/pdf/{ar,en}/<slug>.pdf

الغلاف في الأعلى، ثم العنوان والنص وصوره، ثم هوية الموقع وحسابات التواصل. الخط: أميري.
لا يُعاد صنع الملف إلا إذا تغيّر المقال أو صوره أو الحسابات أو هذا القالب.
التشغيل: python3 build.py && python3 tools/make_pdf.py && python3 build.py
"""
import ast, base64, hashlib, html, json, os, pathlib, re, shutil, sys
from urllib.parse import unquote, urljoin

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "pdf"
MANIFEST = OUT / "manifest.json"
SITE = "https://shoroogmi.com/"
LANGS = {"ar": "blog/articles", "en": "en/blog/articles"}
NAMES = {  # platform: (icon, Arabic name, English name, show the handle?)
    "بريد": ("gmail", "البريد", "Email", True), "إكس": ("x", "إكس", "X", True),
    "إنستغرام": ("instagram", "إنستغرام", "Instagram", True), "سبستاك": ("substack", "سبستاك", "Substack", True),
    "واتساب": ("whatsapp", "قناة واتساب", "WhatsApp Channel", False), "فيسبوك": ("facebook", "فيسبوك", "Facebook", False),
}

CSS = """
@page{size:A4;margin:18mm 20mm}
html{-webkit-print-color-adjust:exact} body{margin:0;font-family:Art;font-size:16pt;line-height:1.85;color:#16324f}
h1{text-align:center;font-size:28pt;margin:0;line-height:1.5}
h1::after{content:"";display:block;width:28mm;height:3px;background:#fbc93d;margin:3mm auto 6mm;border-radius:2px}
h2{font-size:19pt;break-after:avoid} a{color:inherit;text-decoration:none}
p{margin:0 0 2mm;padding-top:2.5mm;text-align:justify;orphans:3;widows:3;break-inside:avoid}
li{break-inside:avoid;margin-bottom:2mm}
blockquote{margin:0 0 4mm;padding:1mm 5mm 3mm;background:#fff6d6;border-inline-start:4px solid #fbc93d;border-radius:6px}
figure{margin:4mm 0 6mm;text-align:center;break-inside:avoid} figcaption{font-size:12pt;color:#5a6b7d}
img{max-width:80%;max-height:80mm;border-radius:8px} figure.top{margin:0 0 4mm} figure.top img{max-height:85mm}
.media-link{text-align:center;text-decoration:underline}
.poem p{text-align:center;margin:0;padding-top:1mm} .poem p.verse-end{margin-bottom:5mm}
footer{break-inside:avoid;margin-top:2mm;padding:2.5mm 4mm;line-height:1.5;border-top:3px solid #fbc93d;background:#e6f5fc;border-radius:0 0 12px 12px;text-align:center;font-size:12pt}
.brand{display:flex;align-items:center;justify-content:center;gap:3mm;font-size:15pt;font-weight:700}
.sun{width:7mm;height:7mm;border-radius:50%;background:#fbc93d;box-shadow:0 0 0 1.6mm #ffe48a}
.links{display:flex;flex-wrap:wrap;justify-content:center;gap:1mm 6mm;margin-top:1mm}
.links a{display:inline-flex;align-items:center;gap:2mm} svg{width:4.5mm;height:4.5mm}
"""


def font_faces():
    ranges = {"arabic": "U+0600-06FF,U+0750-077F,U+0870-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FEFF",
              "latin": "U+0000-00FF,U+2000-206F,U+2122", "latin-ext": "U+0100-02FF,U+1E00-1EFF"}
    faces = ""
    for name, rng in ranges.items():
        for weight in (400, 700):
            data = base64.b64encode((ROOT / "tools" / "pdf-fonts" / f"amiri-{name}-{weight}-normal.woff2").read_bytes()).decode()
            faces += f"@font-face{{font-family:Art;font-weight:{weight};src:url(data:font/woff2;base64,{data});unicode-range:{rng}}}"
    return faces


def footer(lang):
    icons = {}
    for node in ast.parse((ROOT / "build.py").read_text(encoding="utf-8")).body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "BRAND_ICONS":
            icons = ast.literal_eval(node.value)
    links = ""
    for c in yaml.safe_load((ROOT / "content/data/contact.yml").read_text(encoding="utf-8"))["contacts"]:
        if not c.get("url") or c["platform"] not in NAMES:
            continue
        icon, name_ar, name_en, handle = NAMES[c["platform"]]
        name = name_ar if lang == "ar" else name_en
        label = f"{name}: <bdi>{html.escape(c[f'shown_{lang}'])}</bdi>" if handle else name
        links += f'<a href="{html.escape(c["url"])}"><svg viewBox="0 0 24 24"><path fill="currentColor" d="{icons[icon]}"/></svg>{label}</a>'
    me = "شروق المحمادي" if lang == "ar" else "Shoroog Almehmadi"
    home = SITE if lang == "ar" else SITE + "en/"
    return (f'<footer><div class="brand"><span class="sun"></span>{me}</div>'
            f'<a href="{home}"><bdi>shoroogmi.com</bdi></a><div class="links">{links}</div></footer>')


def article(page):
    """العنوان والغلاف والنص من صفحة المقال المبنية، بلا مشغّل الصوت والتعليقات."""
    text = page.read_text(encoding="utf-8")
    title = re.search(r"<h1>(.*?)</h1>", text, re.S).group(1)
    cover = re.search(r'<img class="hero-cover" src="([^"]+)"', text)
    prose = re.search(r'<div class="container narrow prose( poem)?">\n(.*?)\n        <p class="signature">', text, re.S)
    poem, body = bool(prose.group(1)), prose.group(2)
    body = re.sub(r'\s*<div class="(?:audio-player|listen)"[^>]*>.*?</div>', "", body, flags=re.S)
    body = re.sub(r'\s*<p class="excerpt">.*?</p>', "", body, flags=re.S)
    # الفيديو والصوت لا يعملان في PDF: نضع مكانهما رابطًا
    link = lambda url: f'<p class="media-link"><a href="{url}">▶ {url}</a></p>'
    rel = page.relative_to(ROOT).as_posix()
    body = re.sub(r'<div class="yt"><iframe src="https://www\.youtube-nocookie\.com/embed/([\w-]+)".*?</iframe></div>',
                  lambda m: link(f"https://youtu.be/{m.group(1)}"), body, flags=re.S)
    body = re.sub(r'<(video|audio)[^>]*? src="([^"]+)"[^>]*></\1>', lambda m: link(urljoin(SITE + rel, m.group(2))), body)
    body = re.sub(r'href="(?!https?:|mailto:|#)([^"]+)"', lambda m: f'href="{urljoin(SITE + rel, m.group(1))}"', body)
    body = body.replace(' loading="lazy"', "")
    return title, (cover.group(1) if cover else ""), poem, body


def main():
    old = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    template = hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
    new, todo = {}, []
    for lang, folder in LANGS.items():
        foot = footer(lang)
        for page in sorted((ROOT / folder).glob("*.html")):
            if page.name.startswith("_"):
                continue
            title, cover, poem, body = article(page)
            digest = hashlib.sha256((template + foot + title + cover + str(poem) + body).encode())
            for src in [cover] + re.findall(r'<img src="([^"]+)"', body):
                path = page.parent / unquote(src)
                if src and path.is_file():
                    digest.update(path.read_bytes())
            key = f"{lang}/{page.stem}"
            new[key] = digest.hexdigest()[:16]
            if old.get(key) != new[key] or not (OUT / f"{key}.pdf").exists():
                top = f'<figure class="top"><img src="{cover}" alt=""></figure>' if cover else ""
                direction = "rtl" if lang == "ar" else "ltr"
                todo.append((key, page, f'<!doctype html><html lang="{lang}" dir="{direction}"><meta charset="utf-8"><title>{title}</title>'
                             f'<style>{font_faces()}{CSS}</style>{top}<h1>{title}</h1>'
                             f'<div class="{"poem" if poem else ""}">{body}</div>{foot}</html>'))
    for key in set(old) - set(new):
        (OUT / f"{key}.pdf").unlink(missing_ok=True)

    failed = []
    if todo:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path=shutil.which("google-chrome"), args=["--no-sandbox"])
            context = browser.new_context(java_script_enabled=False)
            context.route(re.compile(r"^https?:"), lambda route: route.abort())  # كل الملفات محلية
            tab = context.new_page()
            for key, page, document in todo:
                temp = page.with_name(f"_pdf_{page.stem}.html")
                temp.write_text(document, encoding="utf-8")
                try:
                    tab.goto(temp.as_uri(), wait_until="load")
                    broken = tab.evaluate("async () => { await document.fonts.ready;"
                                          " return [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src')) }")
                    if broken:
                        print(f"صور لم تظهر في {key}: {broken}")
                    (OUT / key).parent.mkdir(parents=True, exist_ok=True)
                    tab.pdf(path=str(OUT / f"{key}.pdf"), prefer_css_page_size=True, print_background=True)
                except Exception as error:  # مقال واحد لا يوقف الباقي؛ يُعاد في التشغيل التالي
                    print(f"تعذّر {key}: {error}")
                    failed.append(key)
                    new.pop(key)
                finally:
                    temp.unlink()
            browser.close()
    OUT.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(json.dumps(new, indent=0, sort_keys=True) + "\n")
    print(f"PDF: صُنع {len(todo) - len(failed)}، تعذّر {len(failed)}، المجموع {len(new)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
