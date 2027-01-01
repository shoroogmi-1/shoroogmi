#!/usr/bin/env python3
"""يصنع ملف PDF لكل مقال (عربي وإنجليزي) من صفحته المبنية: assets/pdf/{ar,en}/<slug>.pdf

الاسم ورابط الموقع وتاريخ النشر أعلى اليمين، ثم العنوان، ثم الغلاف والنص وصوره، ثم حسابات التواصل. تنسيق بسيط على دليل معهد رصانة
(هوامش إنش، تباعد مزدوج، بلا ألوان ولا مربعات). الخط: أميري.
لا يُعاد صنع الملف إلا إذا تغيّر المقال أو صوره أو الحسابات أو هذا القالب.
التشغيل: python3 build.py && python3 tools/make_pdf.py && python3 build.py
"""
import base64, hashlib, html, json, os, pathlib, re, shutil, sys
from urllib.parse import unquote, urljoin

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "pdf"
MANIFEST = OUT / "manifest.json"
SITE = "https://shoroogmi.com/"
LANGS = {"ar": "blog/articles", "en": "en/blog/articles"}
NAMES = {  # platform: (Arabic name, English name, show the handle?)
    "بريد": ("البريد", "Email", True), "إكس": ("إكس", "X", True),
    "إنستغرام": ("إنستغرام", "Instagram", True), "سبستاك": ("سبستاك", "Substack", True),
    "واتساب": ("قناة واتساب", "WhatsApp Channel", False), "فيسبوك": ("فيسبوك", "Facebook", False),
}

CSS = """
@page{size:A4;margin:25.4mm;@bottom-center{content:counter(page);font-family:Art;font-size:11pt}}
body{margin:0;font-family:Art;font-size:20pt;line-height:2;color:#000}
.byline{text-align:start;font-size:17pt;line-height:1.7;margin:0 0 8mm}
h1{text-align:center;font-size:38pt;font-weight:700;color:#17365d;line-height:1.4;margin:0 0 16mm}
h2{font-size:24pt;line-height:1.6;margin:7mm 0 2mm;break-after:avoid} h3{font-size:22pt;line-height:1.7;margin:5mm 0 1mm;break-after:avoid} a{color:#0563c1;text-decoration:underline}
p{margin:0;padding-top:1mm;text-align:justify;text-indent:12.7mm;orphans:3;widows:3;break-inside:avoid}
div>p:first-child,h2+p,figure+p{text-indent:0}
li{break-inside:avoid}
blockquote{margin:3mm 12.7mm} blockquote p{text-indent:0}
figure{margin:4mm 0 6mm;text-align:center;break-inside:avoid} figcaption{font-size:11pt}
img{max-width:75%;max-height:80mm} figure.top{margin:0 0 5mm} figure.top img{max-height:80mm}
.media-link{text-align:center;text-indent:0;text-decoration:underline}
.poem p{text-align:center;text-indent:0} .poem p.verse-end{margin-bottom:4mm}
footer{break-inside:avoid;margin-top:8mm;padding-top:3mm;border-top:1px solid #000;text-align:center;font-size:11pt;line-height:1.8}
.links{display:flex;flex-wrap:wrap;justify-content:center;gap:0 6mm}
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
    links = ""
    for c in yaml.safe_load((ROOT / "content/data/contact.yml").read_text(encoding="utf-8"))["contacts"]:
        if not c.get("url") or c["platform"] not in NAMES or c["url"].startswith("mailto:"):
            continue
        name_ar, name_en, handle = NAMES[c["platform"]]
        name = name_ar if lang == "ar" else name_en
        label = f"{name}: <bdi>{html.escape(c[f'shown_{lang}'])}</bdi>" if handle else name
        links += f'<a href="{html.escape(c["url"])}">{label}</a>'
    home = SITE if lang == "ar" else SITE + "en/"
    return f'<footer><div class="links"><a href="{home}"><bdi>shoroogmi.com</bdi></a>{links}</div></footer>'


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
    date = re.search(r"<li>📅 (.*?)</li>", text).group(1)
    return title, date, (cover.group(1) if cover else ""), poem, body


def main():
    old = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {}
    template = hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
    new, todo = {}, []
    for lang, folder in LANGS.items():
        foot = footer(lang)
        for page in sorted((ROOT / folder).glob("*.html")):
            if page.name.startswith("_"):
                continue
            title, date, cover, poem, body = article(page)
            digest = hashlib.sha256((template + foot + title + date + cover + str(poem) + body).encode())
            for src in [cover] + re.findall(r'<img src="([^"]+)"', body):
                path = page.parent / unquote(src)
                if src and path.is_file():
                    digest.update(path.read_bytes())
            key = f"{lang}/{page.stem}"
            new[key] = digest.hexdigest()[:16]
            if old.get(key) != new[key] or not (OUT / f"{key}.pdf").exists():
                top = f'<figure class="top"><img src="{cover}" alt=""></figure>' if cover else ""
                me = "شروق المحمادي" if lang == "ar" else "Shoroog Almehmadi"
                home = SITE if lang == "ar" else SITE + "en/"
                byline = f'<div class="byline"><div><b>{me}</b></div><div><a href="mailto:shoroogmi1@gmail.com"><bdi>shoroogmi1@gmail.com</bdi></a></div><div>{date}</div></div>'
                direction = "rtl" if lang == "ar" else "ltr"
                todo.append((key, page, f'<!doctype html><html lang="{lang}" dir="{direction}"><meta charset="utf-8"><title>{title}</title>'
                             f'<style>{font_faces()}{CSS}</style>{byline}<h1>{title}</h1>{top}'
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
