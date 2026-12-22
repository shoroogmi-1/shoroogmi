"""«اختيارات القرّاء» (الأكثر تأثيرًا): تُرتَّب المقالات بتفاعل آخر أسبوع، لا بمجموعها منذ البداية.
يُشغَّل يوميًا من GitHub Actions. الدرجة = الزوّار الجدد + القراءات المكتملة الجديدة × ٢ خلال آخر ٧ أيام.
وإلى أن يتجمّع سجلّ ٣ أيام على الأقل يكون الترتيب بعدد زوّار كل مقال."""
import datetime
import glob
import json
import os
import time
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "content", "popular.json")
API = "https://abacus.jasoncameron.dev/get/shoroogmi/"
WINDOW = 7    # أيام التفاعل المحسوبة
MIN_SPAN = 3  # أقل عمر للسجلّ قبل الاعتماد عليه


def count(key):
    for attempt in range(4):
        try:
            req = urllib.request.Request(API + key, headers={"User-Agent": "shoroogmi-popular/1.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return int(json.load(r).get("value") or 0)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return 0
        except Exception:
            pass
        time.sleep(2 + 2 * attempt)
    return None  # تعذّر الجلب


def rank(current, history, today):
    """current: {slug: [visitors, reads]} — history: {date: نفس الشكل}."""
    since = (today - datetime.timedelta(days=WINDOW)).isoformat()
    days = sorted(d for d in history if since <= d < today.isoformat())
    recent = bool(days) and (today - datetime.date.fromisoformat(days[0])).days >= MIN_SPAN
    items = []
    for slug, (visitors, reads) in current.items():
        score = visitors
        if recent:
            base = next((history[d][slug] for d in days if slug in history[d]), [visitors, reads])
            score = max(visitors - base[0], 0) + 2 * max(reads - base[1], 0)
        items.append({"slug": slug, "visitors": visitors, "reads": reads, "score": score})
    items.sort(key=lambda x: (-x["score"], -x["visitors"], -x["reads"], x["slug"]))
    return [x for x in items if x["visitors"] > 0][:20]


def main():
    today = datetime.date.today()
    old = {}
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            old = json.load(f)
    history = old.get("history", {})
    current, failed = {}, 0
    paths = sorted(glob.glob(os.path.join(ROOT, "content", "articles", "*.md")))
    for path in paths:
        slug = os.path.basename(path)[:-3]
        visitors, reads = count(f"visitors-{slug}"), count(f"reads-{slug}")
        if visitors is None or reads is None:
            failed += 1
        else:
            current[slug] = [visitors, reads]
        time.sleep(0.3)
    if failed > len(paths) // 4:  # العدّاد لا يستجيب: نُبقي القائمة السابقة كما هي
        print(f"تعذّر جلب {failed} من {len(paths)}؛ لم تُحدَّث القائمة")
        return
    items = rank(current, history, today)
    history[today.isoformat()] = current
    keep = (today - datetime.timedelta(days=WINDOW)).isoformat()
    history = {d: v for d, v in sorted(history.items()) if d >= keep}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump({"updated": today.isoformat(), "items": items, "history": history}, f,
                  ensure_ascii=False, separators=(",", ":"))
    print("اختيارات القرّاء:", [x["slug"] for x in items[:6]], "| تعذّر:", failed)


if __name__ == "__main__":
    main()
