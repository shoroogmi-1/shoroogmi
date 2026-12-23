// Theme toggle (remembers the choice)
const root = document.documentElement;
const EN = root.lang === "en";
const tr = (ar, en) => (EN ? en : ar);
const themeBtn = document.querySelector(".theme-toggle");

function currentTheme() {
  return root.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}
function updateThemeIcon() {
  themeBtn.textContent = currentTheme() === "dark" ? "☀️" : "🌙";
}
updateThemeIcon();
themeBtn.addEventListener("click", () => {
  const next = currentTheme() === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch (e) {}
  updateThemeIcon();
});

// Mobile menu
const menuBtn = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");
menuBtn.addEventListener("click", () => {
  const open = navLinks.classList.toggle("open");
  menuBtn.setAttribute("aria-expanded", open);
});

// Filters (tags on articles, reading status on books) + optional search
const grid = document.querySelector("[data-filterable]");
if (grid) {
  const items = grid.querySelectorAll("[data-tag]");
  const buttons = document.querySelectorAll(".filter");
  const search = document.querySelector(".search");
  const empty = document.querySelector(".empty");
  let tag = "all";

  function apply() {
    const q = search ? search.value.trim() : "";
    let shown = 0;
    items.forEach((el) => {
      const match = (tag === "all" || el.dataset.tag.split("|").includes(tag)) && (!q || el.textContent.includes(q));
      el.classList.toggle("hidden", !match);
      if (match) shown++;
    });
    if (empty) empty.hidden = shown > 0;
  }

  const intros = document.querySelectorAll(".cat-intro");
  function choose(btn) {
    buttons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    tag = btn.dataset.filter;
    intros.forEach((el) => (el.hidden = el.dataset.for !== tag));
    apply();
  }
  buttons.forEach((btn) => btn.addEventListener("click", () => choose(btn)));
  if (search) search.addEventListener("input", apply);
  // رابط مثل articles.html#الزاوية ٣٦ يفتح الصفحة على ذلك التصنيف
  const fromHash = decodeURIComponent(location.hash.slice(1));
  const hashBtn = fromHash && [...buttons].find((b) => b.dataset.filter === fromHash);
  if (hashBtn) choose(hashBtn);

  // صفحة الرحلات الطويلة: قائمة منسدلة للتصنيف حسب الموضوع، وأخرى للترتيب حسب التاريخ
  const topicSelect = document.querySelector(".filter-select");
  const sortSelect = document.querySelector(".sort-select");
  if (topicSelect) {
    categoryMenu(topicSelect);
    topicSelect.addEventListener("change", () => {
      tag = topicSelect.value;
      intros.forEach((el) => (el.hidden = el.dataset.for !== tag));
      apply();
    });
    if (fromHash && [...topicSelect.options].some((o) => o.value === fromHash)) {
      topicSelect.value = fromHash;
      topicSelect.dispatchEvent(new Event("change"));
    }
  }
  if (sortSelect) {
    const original = [...items];
    sortSelect.addEventListener("change", () => {
      const list = sortSelect.value === "old" ? [...original].reverse() : original;
      list.forEach((el) => grid.appendChild(el));
    });
  }
}

// قائمة التصنيفات مع عدد مقالات كل تصنيف في دائرة (القائمة الأصلية لا تتسع للدوائر، فنبقيها مخفية ونحدّثها)
function categoryMenu(select) {
  const make = (tag, cls, text) => {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const fill = (btn, o) => btn.replaceChildren(make("span", "cat-name", o.textContent), make("span", "cat-count", o.dataset.count));
  const box = make("div", "cat-menu");
  const toggle = make("button", "cat-toggle");
  const list = make("div", "cat-list");
  toggle.type = "button";
  const open = (yes) => {
    list.hidden = !yes;
    toggle.setAttribute("aria-expanded", String(yes));
  };
  const sync = () => {
    fill(toggle, select.options[select.selectedIndex]);
    [...list.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === select.selectedIndex)));
  };
  [...select.options].forEach((o) => {
    const item = make("button", "cat-item");
    item.type = "button";
    fill(item, o);
    item.addEventListener("click", () => {
      select.value = o.value;
      select.dispatchEvent(new Event("change"));
      open(false);
      toggle.focus();
    });
    list.appendChild(item);
  });
  toggle.addEventListener("click", () => open(list.hidden));
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) open(false); });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") { open(false); toggle.focus(); } });
  select.addEventListener("change", sync);
  select.hidden = true;
  box.append(toggle, list);
  select.after(box);
  open(false);
  sync();
}

// Reveal on scroll
const revealEls = document.querySelectorAll(
  ".section-title, .tile, .post-card, .note-card, .book, .blog-door, .quote, .stop-card, .hud, .contact"
);
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }),
    { threshold: 0.12 }
  );
  revealEls.forEach((el) => {
    el.classList.add("reveal");
    observer.observe(el);
  });
}

// Passport map: draw the route between stations and fly the plane along it while scrolling
const map = document.querySelector(".map");
if (map) {
  const svg = map.querySelector(".route");
  const line = map.querySelector(".route-line");
  const done = map.querySelector(".route-done");
  const plane = map.querySelector(".plane");
  const list = map.querySelector(".stations");
  let length = 0;

  function centerOf(node) {
    return {
      x: list.offsetLeft + node.offsetLeft + node.offsetWidth / 2,
      y: list.offsetTop + node.offsetTop + node.offsetHeight / 2,
    };
  }

  function drawRoute() {
    const pts = [...map.querySelectorAll(".node")].map(centerOf);
    if (!pts.length) return;
    const end = map.querySelector(".map-end");
    pts.unshift({ x: pts[0].x, y: 0 });
    pts.push({ x: map.clientWidth / 2, y: end.offsetTop });
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], k = (b.y - a.y) / 2;
      d += ` C ${a.x} ${a.y + k}, ${b.x} ${b.y - k}, ${b.x} ${b.y}`;
    }
    svg.setAttribute("viewBox", `0 0 ${map.clientWidth} ${map.clientHeight}`);
    line.setAttribute("d", d);
    done.setAttribute("d", d);
    length = done.getTotalLength();
    done.style.strokeDasharray = length;
    flyPlane();
  }

  function flyPlane() {
    if (!length) return;
    const rect = map.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, (innerHeight * 0.55 - rect.top) / rect.height));
    const at = progress * length;
    const p = done.getPointAtLength(at);
    const q = done.getPointAtLength(Math.min(length, at + 2));
    const angle = progress >= 1 ? 90 : (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    // the ✈️ emoji points up-right (-45°), so turn it to follow the route
    plane.style.transform =
      `translate(${p.x - plane.offsetWidth / 2}px, ${p.y - plane.offsetHeight / 2}px) rotate(${angle + 45}deg)`;
    done.style.strokeDashoffset = length - at;
  }

  // a small burst of stars when a station is pressed
  map.querySelectorAll(".node").forEach((node) =>
    node.addEventListener("click", () => {
      const c = centerOf(node);
      ["⭐", "✨", "🎉", "⭐", "✨", "💫", "🎈", "⭐"].forEach((e, i) => {
        const s = document.createElement("span");
        s.className = "burst";
        s.textContent = e;
        const a = (i / 8) * 2 * Math.PI;
        s.style.left = `${c.x}px`;
        s.style.top = `${c.y}px`;
        s.style.setProperty("--dx", `${Math.cos(a) * 80}px`);
        s.style.setProperty("--dy", `${Math.sin(a) * 80}px`);
        s.addEventListener("animationend", () => s.remove());
        map.appendChild(s);
      });
    })
  );

  drawRoute();
  addEventListener("resize", drawRoute);
  addEventListener("scroll", flyPlane, { passive: true });
  if (document.fonts) document.fonts.ready.then(drawRoute);
}

// Counters (visitors, reads, likes) are stored in the free Abacus counter service
const COUNTER_API = "https://abacus.jasoncameron.dev";
const COUNTER_NS = "shoroogmi";
const arNum = new Intl.NumberFormat(EN ? "en-US" : "ar-EG");

async function counter(action, key) {
  try {
    const res = await fetch(`${COUNTER_API}/${action}/${COUNTER_NS}/${key}`);
    if (res.status === 404) return 0;
    if (!res.ok) return null;
    return (await res.json()).value ?? 0;
  } catch (e) {
    return null;
  }
}

function showCount(selector, value) {
  document.querySelectorAll(selector).forEach((el) => {
    // Like and share counts stay hidden until the first one (no zero shown)
    if (el.classList.contains("like-count") || el.classList.contains("share-count") || el.classList.contains("art-dl")) {
      el.hidden = !value;
      el.textContent = value ? arNum.format(value) : "";
      return;
    }
    el.textContent = value === null ? "—" : arNum.format(value);
  });
}

function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
    return value;
  } catch (e) {
    return null;
  }
}

// Book downloads: each click on «تحميل الكتاب PDF» adds one to that book's counter
document.querySelectorAll("[data-count-of]").forEach((el) =>
  counter("get", el.dataset.countOf).then((v) => (el.textContent = v === null ? "—" : arNum.format(v))));
document.querySelectorAll(".book-dl").forEach((a) =>
  a.addEventListener("click", () =>
    counter("hit", a.dataset.count).then((v) => {
      if (v !== null) document.querySelectorAll(`[data-count-of="${a.dataset.count}"]`).forEach((el) => (el.textContent = arNum.format(v)));
    })));

// Supabase (comments, ratings, mailing list, visitor stats)
const COMMENTS_URL = "https://fownwnktsvpzfyyndgtt.supabase.co";
const COMMENTS_KEY = "sb_publishable_xfQjqLqa091AzMM30SRp6g_llc9fjPx"; // public key, safe to publish
const sbHeaders = { apikey: COMMENTS_KEY, Authorization: `Bearer ${COMMENTS_KEY}`, "Content-Type": "application/json" };
const sbRpc = (fn, args) => fetch(`${COMMENTS_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: sbHeaders, body: JSON.stringify(args) });

// Visitors: each browser gets a random id and logs one row per day it visits (Supabase, supabase/visits.sql).
// «زوار الموقع» = every browser; «قرّاء دائمون» = browsers seen on two different days or more.
// Until visits.sql has been run in Supabase, the old Abacus counters are used as before.
function visitorId() {
  let id = store("sm-vid");
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID()
      : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
    store("sm-vid", id);
  }
  return id;
}

async function trackVisitOld(today, first) {
  if (!first) {
    store("sm-first-visit", today);
    return { visitors: await counter("hit", "site-visitors") };
  }
  if (first !== today && !store("sm-returning")) {
    store("sm-returning", "1");
    return { returning: await counter("hit", "site-returning") };
  }
  return {};
}

async function trackVisit() {
  const today = new Date().toISOString().slice(0, 10);
  let canStore = false;
  try { localStorage.setItem("sm-test", "1"); canStore = true; } catch (e) {}
  if (!canStore) return false;
  const first = store("sm-first-visit");
  if (store("sm-logged") === today) return true;
  const ok = await sbRpc("log_visit", { p_id: visitorId(), p_first: first || today, p_legacy_returning: !!store("sm-returning") })
    .then((r) => r.ok).catch(() => false);
  if (ok) {
    if (!first) store("sm-first-visit", today);
    store("sm-logged", today);
    return true;
  }
  return trackVisitOld(today, first);
}

// Site visits: every opening of any page or article adds one (Abacus «site-pageviews»).
// «زيارات الموقع» = the visitors counted before + every page/article opened since this counter started.
const pageviews = counter("hit", "site-pageviews");
const plusViews = async (n) => { const v = await pageviews; return n === null ? null : n + (v || 0); };
// «قرّاء دائمون» also grows with every repeated opening: any page or article opened again by a browser
// that has been on the site before (its first page ever is not counted) adds one (Abacus «site-repeat-views»).
const seenBefore = store("sm-seen");
store("sm-seen", "1");
const repeatViews = seenBefore ? counter("hit", "site-repeat-views") : counter("get", "site-repeat-views");
const plusRepeats = async (n) => { const v = await repeatViews; return n === null ? null : n + (v || 0); };

trackVisit().then(async (res) => {
  if (!document.querySelector("[data-stat]")) return;
  const stats = await sbRpc("site_stats", {}).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const row = Array.isArray(stats) ? stats[0] : stats;
  if (row && row.visitors != null) {
    showCount('[data-stat="visitors"]', await plusViews(Number(row.visitors)));
    showCount('[data-stat="returning"]', await plusRepeats(Number(row.regulars)));
    return;
  }
  const fresh = res && typeof res === "object" ? res : {};
  const [visitors, returning] = await Promise.all([
    fresh.visitors ?? counter("get", "site-visitors"), fresh.returning ?? counter("get", "site-returning")]);
  showCount('[data-stat="visitors"]', await plusViews(visitors));
  showCount('[data-stat="returning"]', await plusRepeats(returning));
});

// Article: visitors, completed reads and likes
const post = document.querySelector("#post[data-slug]");
if (post) {
  const slug = post.dataset.slug;
  const readKey = `reads-${slug}`;
  const likeKey = `likes-${slug}`;
  const likeBtn = document.querySelector(".like-btn");

  // Visitors of this article: each browser counts once, the first time it opens the page
  const visitKey = `visitors-${slug}`;
  if (store(`sm-visited-${slug}`)) {
    counter("get", visitKey).then((v) => showCount(".visit-count", v));
  } else {
    counter("hit", visitKey).then((v) => {
      if (v !== null) store(`sm-visited-${slug}`, "1");
      showCount(".visit-count", v);
    });
  }

  counter("get", likeKey).then((v) => showCount(".like-count", v));

  // A read counts once per browser, when the reader reaches the end of the article
  // after spending at least 40% of its reading time (and never less than 15 seconds).
  const started = Date.now();
  const minMs = Math.max(15000, Number(post.dataset.minutes) * 60000 * 0.4);
  let endSeen = false;
  let timer = null;
  function tryCountRead() {
    if (!endSeen || store(`sm-read-${slug}`)) return;
    const wait = minMs - (Date.now() - started);
    if (wait > 0) {
      clearTimeout(timer);
      timer = setTimeout(tryCountRead, wait);
      return;
    }
    store(`sm-read-${slug}`, "1");
    counter("hit", readKey).then((v) => v !== null && showCount(".read-count", v));
  }
  if ("IntersectionObserver" in window) {
    const end = post.querySelector(".signature");
    new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        endSeen = true;
        tryCountRead();
      }
    }).observe(end);
  }

  // Likes: one per browser, no sign-in needed
  function markLiked() {
    likeBtn.classList.add("liked");
    likeBtn.setAttribute("aria-pressed", "true");
    likeBtn.querySelector(".heart").textContent = "❤️";
  }
  if (likeBtn && store(`sm-liked-${slug}`)) markLiked();
  if (likeBtn) likeBtn.addEventListener("click", async () => {
    likeBtn.classList.remove("pop");
    void likeBtn.offsetWidth;
    likeBtn.classList.add("pop");
    if (store(`sm-liked-${slug}`)) return;
    markLiked();
    store(`sm-liked-${slug}`, "1");
    const v = await counter("hit", likeKey);
    if (v !== null) showCount(".like-count", v);
  });
}

// Recorded audio (Hamed's voice): speed button cycles the playback rate
const audioBox = document.querySelector(".audio-player");
if (audioBox) {
  const audio = audioBox.querySelector("audio");
  const rateBtn = audioBox.querySelector(".audio-rate");
  const rates = [1, 1.25, 1.5, 0.8];
  let ri = 0;
  rateBtn.addEventListener("click", () => {
    ri = (ri + 1) % rates.length;
    audio.defaultPlaybackRate = audio.playbackRate = rates[ri];
    rateBtn.textContent = `السرعة ${arNum.format(rates[ri])}×`;
  });
  audio.addEventListener("play", () => { audio.playbackRate = rates[ri]; });
}

// Listen: read the article aloud with the browser's built-in voice for the page's language
const listen = document.querySelector(".listen");
if (listen && "speechSynthesis" in window) {
  const synth = window.speechSynthesis;
  const playBtn = listen.querySelector(".listen-btn");
  const label = listen.querySelector(".listen-label");
  const icon = listen.querySelector(".listen-icon");
  const stopBtn = listen.querySelector(".listen-stop");
  const rateBtn = listen.querySelector(".listen-rate");
  const status = listen.querySelector(".listen-status");
  const rates = [1, 1.25, 1.5, 0.8];
  let rateIndex = 0;
  let queue = [];
  let index = 0;
  let state = "idle"; // idle | playing | paused

  synth.cancel(); // stop anything left over from a previous page
  listen.hidden = false;

  // iPhone/iPad list "enhanced" voices that may not be downloaded; choosing one gives silence,
  // so on Apple devices we only set the language and let the system pick its installed voice.
  const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let useVoice = !isApple;
  let current = null; // keep the utterance referenced so the browser doesn't drop it mid-speech
  // iPhone mutes browser speech when the ring switch is on silent. Playing a silent looping clip
  // while reading puts the page in "media playback" mode, which the silent switch doesn't mute.
  const keepAwake = new Audio("data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAGAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA");
  keepAwake.loop = true;
  keepAwake.setAttribute("playsinline", "");
  function mediaOn() { keepAwake.play().catch(() => {}); }
  function mediaOff() { keepAwake.pause(); }

  function pageVoice() {
    const voices = synth.getVoices().filter((v) => !/enhanced|premium|siri/i.test(v.name));
    const [best, any] = EN ? [/^en[-_]US/i, /^en/i] : [/^ar[-_]SA/i, /^ar/i];
    return voices.find((v) => best.test(v.lang) && v.localService) || voices.find((v) => best.test(v.lang)) ||
      voices.find((v) => any.test(v.lang) && v.localService) || voices.find((v) => any.test(v.lang)) || null;
  }

  // Short sentences keep long paragraphs from being cut off in some browsers
  function buildQueue() {
    const blocks = [document.querySelector(".article-hero h1"),
      ...listen.parentElement.querySelectorAll(":scope > .excerpt, :scope > p:not(.signature), :scope > h2, :scope > blockquote p")];
    const items = [];
    blocks.filter(Boolean).forEach((el) => {
      el.textContent.split(/(?<=[.!؟?؛])\s+/).map((t) => t.trim()).filter(Boolean)
        .forEach((text) => items.push({ el, text }));
    });
    return items;
  }

  function clearHighlight() {
    document.querySelectorAll(".speaking").forEach((el) => el.classList.remove("speaking"));
  }

  function setUi() {
    icon.textContent = state === "playing" ? "⏸" : "🎧";
    label.textContent = state === "playing" ? tr("إيقاف مؤقت", "Pause") : state === "paused" ? tr("متابعة الاستماع", "Resume") : tr("استمع للمقال", "Listen to the article");
    stopBtn.hidden = rateBtn.hidden = state === "idle";
    playBtn.classList.toggle("active", state !== "idle");
  }

  function speakNext() {
    if (state !== "playing") return;
    if (index >= queue.length) return stop();
    const { el, text } = queue[index];
    clearHighlight();
    el.classList.add("speaking");
    const u = new SpeechSynthesisUtterance(text);
    current = u;
    u.lang = EN ? "en-US" : "ar-SA";
    const voice = useVoice ? pageVoice() : null;
    if (voice) u.voice = voice;
    u.rate = rates[rateIndex];
    u.onstart = () => { if (u !== current) return; started = true; clearTimeout(watchdog); };
    u.onend = () => { if (u === current && state === "playing") { index++; speakNext(); } };
    u.onerror = (e) => {
      if (u !== current || e.error === "interrupted" || e.error === "canceled") return;
      stop();
      status.textContent = tr("تعذّرت القراءة الصوتية على هذا الجهاز.", "Read-aloud isn't available on this device.");
    };
    synth.resume(); // Chrome can be left paused, which silently swallows speech
    synth.speak(u);
  }

  // Some phones accept the request but never speak (silent switch on, or no voice for the
  // language installed); after a few seconds without a sound, tell the reader why.
  let started = false;
  let watchdog = null;
  function watchStart() {
    clearTimeout(watchdog);
    if (started) return;
    watchdog = setTimeout(() => {
      if (started || state !== "playing") return;
      // First try again with the system's default voice for the language before giving up
      if (useVoice) {
        useVoice = false;
        synth.cancel();
        speakNext();
        watchStart();
        return;
      }
      stop();
      status.textContent = tr(
        "لم يصدر صوت. تأكد أن الجوال ليس على الوضع الصامت، وأن فيه صوتًا عربيًا (في الآيفون: الإعدادات ← تسهيلات الاستخدام ← المحتوى المنطوق ← الأصوات ← العربية).",
        "No sound came out. Check that your phone isn't on silent and has an English voice installed (on iPhone: Settings → Accessibility → Spoken Content → Voices)."
      );
    }, 3500);
  }

  function stop() {
    state = "idle";
    mediaOff();
    synth.cancel();
    clearHighlight();
    index = 0;
    setUi();
  }

  playBtn.addEventListener("click", () => {
    if (state === "playing") {
      state = "paused";
      mediaOff();
      synth.cancel(); // pause by stopping, then resume from the same sentence
    } else {
      if (state === "idle") {
        queue = buildQueue();
        index = 0;
        started = false;
        status.textContent = pageVoice() || !synth.getVoices().length ? "" : tr("قد لا يحتوي جهازك على صوت عربي.", "Your device may not have an English voice.");
      }
      state = "playing";
      mediaOn();
      speakNext();
      watchStart();
    }
    setUi();
  });
  stopBtn.addEventListener("click", stop);
  rateBtn.addEventListener("click", () => {
    rateIndex = (rateIndex + 1) % rates.length;
    rateBtn.textContent = `${tr("السرعة", "Speed")} ${arNum.format(rates[rateIndex])}×`;
    if (state === "playing") { synth.cancel(); speakNext(); }
  });
  addEventListener("pagehide", () => synth.cancel());
}

// Comments: stored in Supabase. The section stays hidden until both values are filled in.
// Every comment can get replies (one level deep). The writer's replies show her name only (no badge): her device is
// recognised by a secret link (?author=…) opened once, and the database accepts badge replies only with that secret.

// The writer opens https://shoroogmi.com/?author=TOKEN once on her phone/iPad: the token is checked and remembered
const authorParam = new URLSearchParams(location.search).get("author");
const authorReady = (async () => {
  if (authorParam) {
    const url = new URL(location.href);
    url.searchParams.delete("author");
    history.replaceState(null, "", url);
    const ok = await sbRpc("is_author_token", { p_token: authorParam }).then((r) => (r.ok ? r.json() : false)).catch(() => false);
    if (ok) {
      store("sm-author", authorParam);
      alert("أهلًا شروق ✍️ تم تفعيل الرد على التعليقات من هذا الجهاز.");
    } else {
      alert("الرابط غير صحيح، لم يُفعَّل الرد.");
    }
  }
  return store("sm-author") || "";
})();

const commentsBox = document.querySelector(".comments");
if (commentsBox && post && COMMENTS_URL && COMMENTS_KEY) {
  const slug = post.dataset.slug;
  const api = `${COMMENTS_URL}/rest/v1/comments`;
  const headers = sbHeaders;
  const list = commentsBox.querySelector(".comment-list");
  const empty = commentsBox.querySelector(".no-comments");
  const cForm = commentsBox.querySelector(".comment-form");
  const cStatus = commentsBox.querySelector(".comment-status");
  const when = new Intl.DateTimeFormat(EN ? "en-US" : "ar-EG", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" });
  const byId = new Map();
  let threads = false; // true once the database has the reply columns
  let authorToken = "";

  // An email to the writer for every new comment or reply (not for her own replies)
  function notifyWriter(c, parent) {
    const email = commentsBox.dataset.email;
    if (!email) return;
    const link = `${location.origin}${location.pathname}#c-${c.id || ""}`;
    fetch(`https://formsubmit.co/ajax/${email}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        _subject: `${parent ? "💬 ردّ جديد" : "💬 تعليق جديد"}: ${commentsBox.dataset.title || slug}`,
        _template: "box",
        _captcha: "false",
        "المقال": commentsBox.dataset.title || slug,
        "الاسم": c.name,
        "التعليق": c.body,
        ...(parent ? { "ردًّا على": `${parent.name}: ${parent.body.slice(0, 200)}` } : {}),
        "رابط التعليق (للرد)": link,
      }),
    }).catch(() => {});
  }

  // target = the comment or reply being answered; top = the thread's first comment (replies stay one level deep)
  function replyForm(target, top, li) {
    let f = li.querySelector(".reply-form");
    const same = f && f.dataset.target === String(target.id);
    if (f) f.remove();
    if (same) return;
    f = document.createElement("form");
    f.className = "comment-form reply-form";
    f.noValidate = true;
    f.dataset.target = target.id;
    const asAuthor = !!authorToken;
    f.innerHTML = `${asAuthor ? "" : `<input name="name" type="text" maxlength="40" autocomplete="nickname">`}
      <textarea name="body" rows="2" maxlength="1000"></textarea>
      <button type="submit" class="btn btn-primary"></button>
      <p class="comment-status" role="status"></p>`;
    if (!asAuthor) f.name.placeholder = tr("اسمك", "Your name");
    f.body.placeholder = asAuthor ? "ردّك يا شروق…" : tr(`ردّك على ${target.name}…`, `Your reply to ${target.name}…`);
    if (target !== top) f.body.value = `@${target.name} `;
    f.querySelector("button").textContent = tr("أرسل الرد", "Post reply");
    const st = f.querySelector(".comment-status");
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const body = f.body.value.trim();
      const name = asAuthor ? "" : f.name.value.trim();
      st.className = "comment-status";
      if (!body || (!asAuthor && !name)) {
        st.textContent = tr("اكتب اسمك وردّك.", "Write your name and reply.");
        st.classList.add("error");
        return;
      }
      if (!asAuthor && Date.now() - Number(store("sm-last-comment") || 0) < 30000) {
        st.textContent = tr("تمهّل قليلًا قبل التعليق مرة أخرى ☕", "Take a moment before commenting again ☕");
        st.classList.add("error");
        return;
      }
      const btn = f.querySelector("button");
      btn.disabled = true;
      try {
        let saved;
        if (asAuthor) {
          const r = await sbRpc("author_reply", { p_token: authorToken, p_parent: top.id, p_body: body, p_name: "شروق المحمادي" });
          if (!r.ok) throw new Error();
          saved = await r.json();
        } else {
          const r = await fetch(api, { method: "POST", headers: { ...headers, Prefer: "return=representation" },
            body: JSON.stringify({ slug, name, body, parent_id: top.id }) });
          if (!r.ok) throw new Error();
          [saved] = await r.json();
          store("sm-last-comment", String(Date.now()));
          notifyWriter(saved, target);
        }
        f.remove();
        addComment(saved);
      } catch (err) {
        st.textContent = tr("لم يُرسل الرد، حاول مرة أخرى.", "Your reply wasn't sent, please try again.");
        st.classList.add("error");
        btn.disabled = false;
      }
    });
    li.append(f);
    const ta = f.querySelector("textarea");
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  function addComment(c) {
    const li = document.createElement("li");
    if (c.id) { li.id = `c-${c.id}`; byId.set(c.id, { c, li }); }
    const head = document.createElement("p");
    const name = document.createElement("b");
    name.textContent = c.name;
    head.append(name);
    const time = document.createElement("time");
    time.dateTime = c.created_at;
    time.textContent = when.format(new Date(c.created_at));
    head.append(" · ", time);
    const body = document.createElement("p");
    body.textContent = c.body;
    li.append(head, body);
    const parent = c.parent_id && byId.get(c.parent_id);
    if (parent) {
      parent.li.querySelector(".replies").appendChild(li);
      if (threads && c.id) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "reply-btn";
        btn.textContent = tr("↩ ردّ", "↩ Reply");
        btn.addEventListener("click", () => replyForm(c, parent.c, parent.li));
        li.append(btn);
      }
    } else {
      if (threads && c.id) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "reply-btn";
        btn.textContent = tr("↩ ردّ", "↩ Reply");
        btn.addEventListener("click", () => replyForm(c, c, li));
        const replies = document.createElement("ol");
        replies.className = "replies";
        li.append(btn, replies);
      }
      list.appendChild(li);
    }
    empty.hidden = true;
  }

  commentsBox.hidden = false;
  const q = `${api}?slug=eq.${encodeURIComponent(slug)}&order=created_at.asc&select=`;
  fetch(q + "id,name,body,created_at,parent_id,is_author", { headers })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((rows) => { threads = true; return rows; })
    // the reply columns aren't in the database yet: show plain comments as before
    .catch(() => fetch(q + "id,name,body,created_at", { headers }).then((r) => (r.ok ? r.json() : Promise.reject())))
    .then(async (rows) => {
      authorToken = threads ? await authorReady : "";
      rows.filter((c) => !c.parent_id).forEach(addComment);
      rows.filter((c) => c.parent_id).forEach(addComment);
      empty.hidden = rows.length > 0;
      const target = location.hash.startsWith("#c-") && document.getElementById(location.hash.slice(1));
      if (target) { target.classList.add("flash"); target.scrollIntoView({ block: "center" }); }
    })
    .catch(() => { empty.hidden = false; empty.textContent = tr("تعذّر تحميل التعليقات الآن.", "Comments couldn't be loaded right now."); });

  cForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(cForm);
    const name = data.get("name").trim();
    const body = data.get("body").trim();
    cStatus.className = "comment-status";
    if (data.get("website")) return; // a bot filled the hidden field
    if (!name || !body) {
      cStatus.textContent = tr("اكتب اسمك وتعليقك.", "Write your name and comment.");
      cStatus.classList.add("error");
      return;
    }
    const last = Number(store("sm-last-comment") || 0);
    if (Date.now() - last < 30000) {
      cStatus.textContent = tr("تمهّل قليلًا قبل التعليق مرة أخرى ☕", "Take a moment before commenting again ☕");
      cStatus.classList.add("error");
      return;
    }
    const button = cForm.querySelector("button");
    button.disabled = true;
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ slug, name, body }),
      });
      if (!res.ok) throw new Error();
      const [saved] = await res.json();
      const c = saved || { name, body, created_at: new Date().toISOString() };
      addComment(c);
      notifyWriter(c, null);
      store("sm-last-comment", String(Date.now()));
      cForm.reset();
      cStatus.textContent = tr("وصل تعليقك إلى البرج ✈️", "Your comment reached the tower ✈️");
      cStatus.classList.add("success");
    } catch (err) {
      cStatus.textContent = tr("لم يُرسل التعليق، حاول مرة أخرى.", "Your comment wasn't sent, please try again.");
      cStatus.classList.add("error");
    } finally {
      button.disabled = false;
    }
  });
}

// «ما قاله المسافرون»: every article comment in one place, newest first, each with its replies and a link to it
const allComments = document.querySelector(".all-comments");
if (allComments) {
  const titles = JSON.parse(allComments.dataset.titles || "{}");
  const base = allComments.dataset.base || "blog/articles/";
  const fallback = allComments.dataset.fallback || base; // an article not translated yet: open the Arabic one
  const emptyEl = document.querySelector(".ac-empty");
  const countEl = document.querySelector(".ac-count");
  const when = new Intl.DateTimeFormat(EN ? "en-US" : "ar-EG", { day: "numeric", month: "long", year: "numeric" });
  const q = `${COMMENTS_URL}/rest/v1/comments?order=created_at.desc&limit=1000&select=`;
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  function card(c) {
    const li = el("li");
    const head = el("p", "ac-head");
    head.append(el("b", "", c.name));
    const time = el("time", "", when.format(new Date(c.created_at)));
    time.dateTime = c.created_at;
    head.append(" · ", time);
    li.append(head, el("p", "ac-body", c.body));
    return li;
  }
  fetch(q + "id,slug,name,body,created_at,parent_id,is_author", { headers: sbHeaders })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => fetch(q + "id,slug,name,body,created_at", { headers: sbHeaders }).then((r) => (r.ok ? r.json() : Promise.reject())))
    .then((rows) => {
      const tops = rows.filter((c) => !c.parent_id);
      const replies = rows.filter((c) => c.parent_id).reverse(); // oldest reply first under each comment
      tops.forEach((c) => {
        const li = card(c);
        const link = el("a", "ac-article", `📍 ${titles[c.slug] || c.slug}`);
        link.href = `${titles[c.slug] ? base : fallback}${encodeURIComponent(c.slug)}.html#c-${c.id}`;
        li.prepend(link);
        const ol = el("ol", "replies");
        replies.filter((r) => r.parent_id === c.id).forEach((r) => ol.append(card(r)));
        li.append(ol);
        const go = el("a", "ac-reply", tr("↩ ردّ في المقال", "↩ Reply on the article"));
        go.href = link.href;
        li.append(go);
        allComments.append(li);
      });
      if (tops.length) {
        emptyEl.hidden = true;
        countEl.hidden = false;
        countEl.textContent = tr(`${arNum.format(tops.length)} تعليق و${arNum.format(rows.length - tops.length)} ردّ`, `${tops.length} comments, ${rows.length - tops.length} replies`);
      }
    })
    .catch(() => { emptyEl.textContent = tr("تعذّر تحميل التعليقات الآن.", "Comments couldn't be loaded right now."); });
}

// Contact form: sends the message straight to the writer's inbox through FormSubmit (no email app needed)
const form = document.querySelector(".contact-form");
if (form) {
  const statusEl = form.querySelector(".form-status");
  const btn = form.querySelector('button[type="submit"]');
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const name = data.get("name").trim();
    const email = (data.get("email") || "").trim();
    const topic = data.get("topic");
    const message = data.get("message").trim();

    statusEl.className = "form-status";
    if (!name || !message) {
      statusEl.textContent = tr("يرجى كتابة اسمك ورسالتك.", "Please write your name and message.");
      statusEl.classList.add("error");
      return;
    }
    if (data.get("_honey")) return;
    btn.disabled = true;
    statusEl.textContent = tr("جارٍ الإرسال…", "Sending…");
    try {
      const res = await fetch(`https://formsubmit.co/ajax/${form.dataset.email}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          _subject: `${tr("برج المراقبة", "Control Tower")}: ${topic} ${tr("من", "from")} ${name}`,
          _template: "box",
          _captcha: "false",
          name, ...(email ? { email } : {}), topic, message,
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || out.success === false || out.success === "false") throw new Error(out.message || res.status);
      form.reset();
      statusEl.textContent = tr("وصلت رسالتك إلى البرج ✈️ شكرًا لك!", "Your message reached the Tower ✈️ Thank you!");
      statusEl.classList.add("success");
    } catch (err) {
      statusEl.textContent = tr("تعذّر الإرسال الآن، حاول مرة أخرى بعد قليل.", "Couldn't send right now. Please try again shortly.");
      statusEl.classList.add("error");
    } finally {
      btn.disabled = false;
    }
  });
}

// Home page "Rate us": star rating + quick comment. Each rating is saved in Supabase (the database only lets the
// public read positive ones: 4–5 stars with a comment) and also emailed to the writer through FormSubmit.
const RATINGS_API = `${COMMENTS_URL}/rest/v1/ratings`;

// صفحة إلغاء الاشتراك: الرابط في آخر كل رسالة فيه رمز خاص بالمشترك
const unsubBox = document.querySelector(".unsub-box");
if (unsubBox) {
  const statusEl = unsubBox.querySelector(".unsub-status");
  const tok = new URLSearchParams(location.search).get("t") || "";
  if (!/^[0-9a-f-]{36}$/i.test(tok)) {
    statusEl.textContent = tr("الرابط غير مكتمل. افتح رابط «إلغاء الاشتراك» من الرسالة نفسها.", "This link is incomplete. Open the “Unsubscribe” link from the email itself.");
  } else {
    fetch(`${COMMENTS_URL}/rest/v1/rpc/unsubscribe`, { method: "POST", headers: sbHeaders, body: JSON.stringify({ p_token: tok }) })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((done) => {
        statusEl.textContent = done
          ? tr("تم إلغاء اشتراكك، ولن تصلك رسائل بعد اليوم. سعدنا برفقتك 🌸", "You've been unsubscribed and won't get more emails. It was lovely having you 🌸")
          : tr("هذا البريد غير مشترك (ربما أُلغي اشتراكه من قبل).", "This email isn't subscribed (maybe it was already removed).");
      })
      .catch(() => { statusEl.textContent = tr("تعذّر الإلغاء الآن، حاول مرة أخرى بعد قليل.", "Couldn't unsubscribe right now. Please try again shortly."); });
  }
}

// القائمة البريدية للموقع: البريد يُحفظ في جدول subscribers، ويصل إشعار به إلى بريد الكاتبة
document.querySelectorAll(".newsletter-box").forEach((box) => box.addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = box.querySelector(".form-status");
  const btn = box.querySelector("button[type=submit]");
  const email = box.email.value.trim();
  statusEl.className = "form-status";
  if (box._honey.value) return;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    statusEl.textContent = tr("اكتب بريدًا صحيحًا، مثل name@example.com", "Please enter a valid email, like name@example.com");
    statusEl.classList.add("error");
    return;
  }
  btn.disabled = true;
  const saved = fetch(`${COMMENTS_URL}/rest/v1/subscribers`, {
    method: "POST",
    headers: { ...sbHeaders, Prefer: "return=minimal" },
    body: JSON.stringify({ email, lang: EN ? "en" : "ar" }),
  }).then((r) => (r.ok ? "new" : r.status === 409 ? "already" : false)).catch(() => false);
  const mailed = fetch(`https://formsubmit.co/ajax/${box.dataset.email}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ _subject: tr("مشترك جديد في القائمة البريدية", "New mailing-list subscriber"), _template: "box", _captcha: "false",
      email, page: EN ? "English" : "العربية" }),
  }).then(async (r) => { const out = await r.json().catch(() => ({})); return r.ok && out.success !== false && out.success !== "false"; })
    .catch(() => false);
  const [s, m] = await Promise.all([saved, mailed]);
  if (s === "already") {
    statusEl.textContent = tr("أنت مشترك بالفعل 🌸", "You're already subscribed 🌸");
    statusEl.classList.add("success");
    box.reset();
  } else if (s || m) {
    statusEl.textContent = tr("تم اشتراكك ✈️ سيصلك كل جديد.", "You're subscribed ✈️ Every new post will reach you.");
    statusEl.classList.add("success");
    box.reset();
  } else {
    statusEl.textContent = tr("تعذّر الاشتراك الآن، حاول مرة أخرى بعد قليل.", "Couldn't subscribe right now. Please try again shortly.");
    statusEl.classList.add("error");
  }
  btn.disabled = false;
}));
const rateBox = document.querySelector(".rate-box");
if (rateBox) {
  const statusEl = rateBox.querySelector(".form-status");
  const btn = rateBox.querySelector('button[type="submit"]');
  rateBox.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = new FormData(rateBox);
    const stars = Number(data.get("stars") || 0);
    const note = (data.get("note") || "").trim();
    const name = (data.get("name") || "").trim();
    statusEl.className = "form-status";
    if (!stars) {
      statusEl.textContent = tr("اختر عدد النجوم أولًا ⭐", "Please pick a number of stars first ⭐");
      statusEl.classList.add("error");
      return;
    }
    if (data.get("_honey")) return;
    btn.disabled = true;
    statusEl.textContent = tr("جارٍ الإرسال…", "Sending…");
    const starText = "★".repeat(stars) + "☆".repeat(5 - stars) + ` (${stars}/5)`;
    const saved = fetch(RATINGS_API, {
      method: "POST",
      headers: { ...sbHeaders, Prefer: "return=minimal" },
      body: JSON.stringify({ stars, name: name || null, body: note || null, lang: EN ? "en" : "ar" }),
    }).then((r) => r.ok).catch(() => false);
    const mailed = fetch(`https://formsubmit.co/ajax/${rateBox.dataset.email}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        _subject: `${tr("تقييم الموقع", "Site rating")}: ${starText}`,
        _template: "box",
        _captcha: "false",
        rating: starText,
        name: name || "—",
        comment: note || "—",
        page: EN ? "English" : "العربية",
      }),
    }).then(async (r) => { const out = await r.json().catch(() => ({})); return r.ok && out.success !== false && out.success !== "false"; })
      .catch(() => false);
    const [ok1, ok2] = await Promise.all([saved, mailed]);
    if (ok1 || ok2) {
      rateBox.reset();
      statusEl.textContent = tr("وصل تقييمك ✈️ شكرًا لأنك سافرت معنا!", "Your rating has landed ✈️ Thank you for traveling with us!");
      statusEl.classList.add("success");
      if (ok1 && stars >= 4 && note) { loadTestimonials(); loadVoices(); }
    } else {
      statusEl.textContent = tr("تعذّر الإرسال الآن، حاول مرة أخرى بعد قليل.", "Couldn't send right now. Please try again shortly.");
      statusEl.classList.add("error");
    }
    btn.disabled = false;
  });
}

// "What travelers said": positive ratings only (the database returns only 4–5 stars with a comment).
// On the home page it is a strip that scrolls sideways; testimonials.html shows them all.
const testimonialList = document.querySelector(".testimonial-list");
function loadTestimonials() {
  if (!testimonialList) return;
  const limit = Number(testimonialList.dataset.limit || 12);
  const esc = (str) => str.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  fetch(`${RATINGS_API}?select=stars,name,body,created_at&order=created_at.desc&limit=${limit}`, { headers: sbHeaders })
    .then((r) => (r.ok ? r.json() : []))
    .then((rows) => {
      rows = rows.filter((r) => r.stars >= 4 && r.body);
      if (!rows.length) return; // keep the "be the first" message
      testimonialList.innerHTML = rows.map((r) => `
        <figure class="testimonial">
          <p class="t-stars" aria-label="${r.stars}/5">${"★".repeat(r.stars)}</p>
          <blockquote dir="auto">${esc(r.body)}</blockquote>
          <figcaption>— ${esc(r.name || tr("مسافر", "A traveler"))}</figcaption>
        </figure>`).join("");
    })
    .catch(() => {});
}
loadTestimonials();

// الرئيسية: أحدث تعليقات المقالات والتقييمات الإيجابية، ١٠ على الأكثر في شريط يُمرَّر؛ رابط الصفحة الكاملة يظهر إذا زادت
const voices = document.querySelector(".voices");
function loadVoices() {
  if (!voices) return;
  const MAX = 10;
  const titles = JSON.parse(voices.dataset.titles || "{}");
  const base = voices.dataset.base, fallback = voices.dataset.fallback || base;
  const when = new Intl.DateTimeFormat(EN ? "en-US" : "ar-EG", { day: "numeric", month: "long" });
  const get = (path) => fetch(`${COMMENTS_URL}/rest/v1/${path}`, { headers: sbHeaders }).then((r) => (r.ok ? r.json() : Promise.reject()));
  const q = `comments?order=created_at.desc&limit=${MAX + 1}&select=id,slug,name,body,created_at`;
  const comments = get(`${q}&parent_id=is.null`).catch(() => get(q)).catch(() => []);
  const ratings = get(`ratings?order=created_at.desc&limit=${MAX + 1}&select=stars,name,body,created_at`)
    .then((rows) => rows.filter((r) => r.stars >= 4 && r.body)).catch(() => []);
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  Promise.all([comments, ratings]).then(([c, r]) => {
    const all = [...c, ...r].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (!all.length) return;
    voices.textContent = "";
    all.slice(0, MAX).forEach((x) => {
      const card = el(x.slug ? "a" : "div", "voice");
      if (x.slug) card.href = `${titles[x.slug] ? base : fallback}${encodeURIComponent(x.slug)}.html#c-${x.id}`;
      const body = el("p", "voice-body", x.body);
      body.dir = "auto";
      card.append(body, el("b", "voice-name", x.name || tr("مسافر", "A traveler")));
      card.append(el("span", "voice-meta", x.slug ? `📍 ${titles[x.slug] || x.slug} · ${when.format(new Date(x.created_at))}` : `${"★".repeat(x.stars)} · ${when.format(new Date(x.created_at))}`));
      voices.append(card);
    });
    voices.closest("section").querySelector(".more").hidden = all.length <= MAX;
  });
}
loadVoices();

// Share buttons: the phone's share sheet when available, otherwise copy the link
const shareSlug = document.querySelector("#post[data-slug]")?.dataset.slug;
const shareKey = shareSlug ? `shares-${shareSlug}` : null;
let shareTotal = null;
if (shareKey) counter("get", shareKey).then((v) => { shareTotal = v; showCount(".share-count", v); });
// A share counts once per browser, only when it actually went through
async function countShare() {
  if (!shareKey || store(`sm-shared-${shareSlug}`)) return;
  store(`sm-shared-${shareSlug}`, "1");
  const v = await counter("hit", shareKey);
  if (v !== null) { shareTotal = v; showCount(".share-count", v); }
}
document.querySelectorAll("button.share-btn").forEach((btn) => {
  const original = btn.innerHTML;
  const done = (msg) => {
    btn.textContent = msg;
    btn.classList.add("done");
    setTimeout(() => { btn.innerHTML = original; btn.classList.remove("done"); showCount(".share-count", shareTotal); }, 2200);
  };
  btn.addEventListener("click", async () => {
    const { url, title } = btn.dataset;
    if (navigator.share) {
      try { await navigator.share({ title, url }); countShare(); } catch (e) { /* closed by the reader */ }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      done("✓");
      countShare();
    } catch (e) {
      window.prompt(tr("انسخ الرابط:", "Copy the link:"), url);
    }
  });
});

// PDF downloads: counted once per browser, shown beside the button after the first one
const dlKey = shareSlug ? `downloads-${shareSlug}` : null;
if (dlKey && document.querySelector(".pdf-btn")) {
  counter("get", dlKey).then((v) => showCount(".art-dl", v));
  document.querySelectorAll(".pdf-btn").forEach((link) => link.addEventListener("click", async () => {
    if (store(`sm-downloaded-${shareSlug}`)) return;
    store(`sm-downloaded-${shareSlug}`, "1");
    const v = await counter("hit", dlKey);
    if (v !== null) showCount(".art-dl", v);
  }));
}

// Reader highlights & notes: select text inside an article paragraph to highlight it, add a private note,
// or share the quote. Everything stays in this browser (localStorage); nobody else sees it.
if (post) {
  const prose = post.querySelector(".prose");
  const slug = post.dataset.slug;
  const KEY = `sm-hl-${EN ? "en" : "ar"}-${slug}`;
  const blocks = () => [...prose.querySelectorAll(":scope > p:not(.signature):not(.excerpt), :scope > h2, :scope > blockquote p")];
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; } };
  const save = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} };
  let list = load();

  const bar = document.createElement("div");
  bar.className = "hl-bar";
  bar.hidden = true;
  document.body.appendChild(bar);

  // offset of (node, offset) inside a block's text
  function textOffset(block, node, offset) {
    const r = document.createRange();
    r.setStart(block, 0);
    r.setEnd(node, offset);
    return r.toString().length;
  }

  function wrap(block, start, end, id) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let pos = 0, n;
    const parts = [];
    while ((n = walker.nextNode())) {
      const len = n.data.length, a = Math.max(start - pos, 0), b = Math.min(end - pos, len);
      if (a < b) parts.push([n, a, b]);
      pos += len;
    }
    parts.forEach(([node, a, b]) => {
      const r = document.createRange();
      r.setStart(node, a);
      r.setEnd(node, b);
      const m = document.createElement("mark");
      m.className = "hl";
      m.dataset.hl = id;
      r.surroundContents(m);
    });
  }

  function render() {
    prose.querySelectorAll("mark.hl").forEach((m) => m.replaceWith(...m.childNodes));
    prose.normalize();
    const bs = blocks();
    list.forEach((h) => {
      const b = bs[h.b];
      if (!b || b.textContent.slice(h.s, h.e) !== h.t) return; // text changed since: skip quietly
      wrap(b, h.s, h.e, h.id);
      if (h.note) prose.querySelectorAll(`mark[data-hl="${h.id}"]`).forEach((m) => m.classList.add("has-note"));
    });
  }

  // على الجوال قائمة النسخ/اللصق في النظام تظهر عند النص المظلَّل؛ فنثبّت شريطنا أسفل الشاشة حتى لا تغطيه
  const touch = window.matchMedia("(pointer: coarse)");
  function place(rect) {
    bar.hidden = false;
    bar.classList.toggle("docked", touch.matches);
    if (touch.matches) { bar.style.top = bar.style.left = ""; return; }
    const top = window.scrollY + rect.bottom + 10;
    const left = Math.min(Math.max(window.scrollX + rect.left + rect.width / 2 - bar.offsetWidth / 2, 8), window.innerWidth - bar.offsetWidth - 8);
    bar.style.top = `${top}px`;
    bar.style.left = `${left}px`;
  }
  const hide = () => { bar.hidden = true; };

  async function shareQuote(text) {
    const title = document.querySelector(".article-hero h1")?.textContent.trim() || document.title;
    const msg = `«${text}»\n— ${title}`;
    if (navigator.share) { try { await navigator.share({ text: msg, url: location.href.split("#")[0] }); } catch (e) {} return; }
    try { await navigator.clipboard.writeText(`${msg}\n${location.href.split("#")[0]}`); flash(tr("✓ نُسخ الاقتباس", "✓ Quote copied")); } catch (e) {}
  }
  function flash(msg) {
    bar.innerHTML = `<span class="hl-msg">${msg}</span>`;
    setTimeout(hide, 1600);
  }

  function noteDialog(h) {
    const v = window.prompt(tr("ملاحظتك على هذا الاقتباس (تبقى في جهازك فقط):", "Your note on this passage (stays on your device only):"), h.note || "");
    if (v === null) return;
    h.note = v.trim();
    save(list);
    render();
  }

  // a fresh selection inside one paragraph → toolbar
  let pending = null;
  function onSelect() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    const bs = blocks();
    const bi = bs.findIndex((b) => b.contains(range.startContainer) && b.contains(range.endContainer));
    if (bi === -1) return;
    const b = bs[bi];
    const s = textOffset(b, range.startContainer, range.startOffset), e = textOffset(b, range.endContainer, range.endOffset);
    const text = b.textContent.slice(s, e);
    if (!text.trim()) return;
    pending = { b: bi, s, e, t: text };
    bar.innerHTML = `<button type="button" data-a="hl">🖍 ${tr("ظلّل", "Highlight")}</button><button type="button" data-a="note">✍️ ${tr("ملاحظة", "Note")}</button><button type="button" data-a="share">🔗 ${tr("شارك الاقتباس", "Share quote")}</button>`;
    place(range.getBoundingClientRect());
  }
  let selTimer = null;
  document.addEventListener("selectionchange", () => { clearTimeout(selTimer); selTimer = setTimeout(onSelect, 250); });

  // clicking an existing highlight → its menu
  prose.addEventListener("click", (e) => {
    const m = e.target.closest("mark.hl");
    if (!m || !window.getSelection().isCollapsed) return;
    const h = list.find((x) => x.id === m.dataset.hl);
    if (!h) return;
    pending = { existing: h };
    bar.innerHTML = (h.note ? `<p class="hl-note">✍️ ${h.note.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</p>` : "") +
      `<button type="button" data-a="note">✍️ ${h.note ? tr("عدّل الملاحظة", "Edit note") : tr("أضف ملاحظة", "Add note")}</button><button type="button" data-a="share">🔗 ${tr("شارك", "Share")}</button>${h.note ? `<button type="button" data-a="delnote">✖️ ${tr("احذف الملاحظة", "Delete note")}</button>` : ""}<button type="button" data-a="del">🗑 ${tr("أزل التظليل", "Remove")}</button>` +
      (list.length > 1 ? `<button type="button" data-a="clear">🧹 ${tr("امسح كل تظليلي وملاحظاتي هنا", "Clear all my highlights here")}</button>` : "");
    place(m.getBoundingClientRect());
  });

  bar.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection while tapping the bar
  bar.addEventListener("click", (e) => {
    const a = e.target.closest("button")?.dataset.a;
    if (!a || !pending) return;
    if (pending.existing) {
      const h = pending.existing;
      if (a === "del") { list = list.filter((x) => x !== h); save(list); render(); hide(); }
      if (a === "delnote") { h.note = ""; save(list); render(); flash(tr("✓ حُذفت الملاحظة", "✓ Note deleted")); }
      if (a === "clear") {
        // ضغطة أولى للتنبيه، والثانية للمسح؛ حتى لا يُمسح كل شيء بلمسة خاطئة
        const btn = e.target.closest("button");
        if (!btn.dataset.sure) { btn.dataset.sure = "1"; btn.textContent = tr("⚠️ متأكد؟ اضغط مرة ثانية للمسح", "⚠️ Sure? Tap again to clear"); return; }
        list = []; save(list); render(); flash(tr("✓ مُسح كل التظليل والملاحظات", "✓ All highlights cleared"));
      }
      if (a === "note") { hide(); noteDialog(h); }
      if (a === "share") shareQuote(h.t);
      return;
    }
    if (a === "share") { shareQuote(pending.t); return; }
    const h = { id: Date.now().toString(36), ...pending };
    list.push(h);
    save(list);
    window.getSelection().removeAllRanges();
    render();
    hide();
    if (a === "note") noteDialog(h);
  });
  document.addEventListener("click", (e) => { if (!bar.contains(e.target) && !e.target.closest("mark.hl") && window.getSelection().isCollapsed) hide(); });
  window.addEventListener("resize", hide);

  render();
}

// Site search: titles and full article text. Arabic is matched ignoring diacritics and
// letter variants (أ/إ/آ → ا، ة → ه، ى → ي), English ignoring case.
const searchForm = document.querySelector(".site-search");
if (searchForm) {
  const input = searchForm.querySelector("input");
  const countEl = document.querySelector(".search-count");
  const list = document.querySelector(".search-results");
  let docs = null;

  const DIAC = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
  function normChar(c) {
    if (DIAC.test(c)) return "";
    if ("إأآٱ".includes(c)) return "ا";
    if (c === "ى") return "ي";
    if (c === "ة") return "ه";
    if (c === "ؤ") return "و";
    if (c === "ئ") return "ي";
    return c.toLowerCase();
  }
  // normalized text plus, for each normalized char, its index in the original
  function normMap(str) {
    let n = "";
    const map = [];
    for (let i = 0; i < str.length; i++) {
      const c = normChar(str[i]);
      for (const ch of c) { n += ch; map.push(i); }
    }
    return { n, map };
  }
  const norm = (str) => normMap(str).n;
  const esc = (str) => str.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function highlight(text, words) {
    const { n, map } = normMap(text);
    const spans = [];
    words.forEach((w) => {
      let i = n.indexOf(w);
      while (i !== -1) { spans.push([map[i], map[i + w.length - 1] + 1]); i = n.indexOf(w, i + w.length); }
    });
    spans.sort((a, b) => a[0] - b[0]);
    let out = "", pos = 0;
    spans.forEach(([a, b]) => { if (a < pos) return; out += esc(text.slice(pos, a)) + "<mark>" + esc(text.slice(a, b)) + "</mark>"; pos = b; });
    return out + esc(text.slice(pos));
  }

  function snippet(text, words) {
    const { n, map } = normMap(text);
    const i = n.indexOf(words[0]);
    if (i === -1) return highlight(text.slice(0, 180), words) + (text.length > 180 ? "…" : "");
    const start = Math.max(0, map[i] - 80);
    const end = Math.min(text.length, map[i] + 140);
    return (start > 0 ? "…" : "") + highlight(text.slice(start, end), words) + (end < text.length ? "…" : "");
  }

  function run() {
    const q = input.value.trim();
    const words = norm(q).split(/\s+/).filter((w) => w.length > 1);
    const url = new URL(location.href);
    if (q) url.searchParams.set("q", q); else url.searchParams.delete("q");
    history.replaceState(null, "", url);
    if (!words.length) { list.innerHTML = ""; countEl.textContent = ""; return; }
    const hits = [];
    docs.forEach((d) => {
      const t = d.nt, x = d.nx;
      if (!words.every((w) => t.includes(w) || x.includes(w))) return;
      let score = 0;
      const phrase = words.join(" ");
      if (words.length > 1) { if (t.includes(phrase)) score += 60; if (x.includes(phrase)) score += 25; }
      words.forEach((w) => { if (t.includes(w)) score += 20; score += Math.min(10, x.split(w).length - 1); });
      hits.push({ d, score });
    });
    hits.sort((a, b) => b.score - a.score);
    countEl.textContent = hits.length
      ? tr(`عدد النتائج: ${arNum.format(hits.length)}`, `${hits.length} result${hits.length > 1 ? "s" : ""}`)
      : tr("لا توجد نتائج لهذه الكلمة.", "No results for that word.");
    list.innerHTML = hits.slice(0, 60).map(({ d }) => `
      <li class="search-hit">
        <a href="${d.u}"><h3>${highlight(d.t, words)}</h3></a>
        <p>${snippet(d.x, words)}</p>
        <p class="meta">${esc(d.d)} · ${d.c.map(esc).join("، ")}</p>
      </li>`).join("");
  }

  let timer = null;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => docs && run(), 150); });
  searchForm.addEventListener("submit", (e) => { e.preventDefault(); docs && run(); });

  countEl.textContent = tr("جارٍ تحميل الفهرس…", "Loading the index…");
  fetch(searchForm.dataset.index)
    .then((r) => r.json())
    .then((data) => {
      docs = data.map((d) => ({ ...d, nt: norm(d.t), nx: norm(d.x) }));
      countEl.textContent = "";
      const q = new URLSearchParams(location.search).get("q");
      if (q) input.value = q;
      run();
    })
    .catch(() => { countEl.textContent = tr("تعذّر تحميل البحث، حدّث الصفحة.", "Couldn't load search. Please refresh."); });
  input.focus();
}

document.querySelectorAll(".year").forEach((el) => (el.textContent = new Date().getFullYear()));

// ---------- «تذكرة»: تبقى ٢٤ ساعة من وقت نشرها ثم تنتقل إلى «تذاكر قديمة» ----------
(function () {
  var DAY = 864e5, SECONDS = 10, now = Date.now();
  var age = function (c) { return now - Date.parse(c.dataset.ts); };

  // اليوم والتاريخ على البطاقة والصورة المحفوظة: الهجري أولًا ثم الميلادي
  function tzDates(ts) {
    var d = new Date(ts);
    var f = function (locale, o) { o.timeZone = "Asia/Riyadh"; return new Intl.DateTimeFormat(locale, o).format(d); };
    var full = { day: "numeric", month: "long", year: "numeric" };
    if (EN) return [f("en-GB", { weekday: "long" }) + " " + f("en-GB-u-ca-islamic-umalqura", Object.assign({}, full)), f("en-GB", Object.assign({}, full))];
    var hijri = f("ar-SA-u-ca-islamic-umalqura-nu-arab", Object.assign({}, full)).replace(/\s*هـ$/, "");
    return [f("ar-EG", { weekday: "long" }) + " " + hijri + " هـ", f("ar-EG-u-ca-gregory-nu-arab", Object.assign({}, full)) + " م"];
  }

  // إحصاءات الرئيسية: عدد التذاكر المنشورة، ومجموع مشاهداتها (كل عرض لبطاقة يُحسب ولو تكرر)
  document.querySelectorAll("[data-tz-count]").forEach(function (el) {
    el.textContent = arNum.format(el.dataset.tzCount.split(" ").filter(function (t) { return Date.parse(t) <= now; }).length);
  });
  var views = document.querySelector("[data-tz-views]");
  function showViews(v) { if (views) views.textContent = v === null ? "—" : arNum.format(v); }
  if (views) counter("get", "tz-views").then(showViews);

  // عدّاد تحميلات كل تذكرة، ولا يظهر الرقم قبل أول تحميل
  function dlKey(card) { return "tz-dl-" + card.dataset.ts.replace(/\D/g, "").slice(0, 12) + (card.dataset.n > 1 ? "-" + card.dataset.n : ""); }
  function showDl(card, v) {
    var el = card.querySelector(".tz-count");
    if (!v) return;
    el.textContent = arNum.format(v);
    el.hidden = false;
  }

  function tzStub(ts) {
    return '<div class="tz-stub"><button type="button" class="tz-save" title="' + tr("حفظ كصورة", "Save as image") + '" aria-label="' + tr("اقتطع التذكرة", "Tear off the ticket") + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.2 3h3.6v7.4h3.4L12 16l-5.2-5.6h3.4zM4 15v5h16v-5"/></svg></button><span class="tz-count" hidden></span><b class="tz-site" dir="ltr">shoroogmi.com</b><p class="tz-when">' + tzDates(ts).join(" · ") + "</p></div>";
  }

  // يرسم البطاقة بمقاس الستوري والحالات (١٠٨٠×١٩٢٠) بلونها ونصها، واليوم والتاريخ
  function tzImage(card, page) {
    var W = 1080, H = 1920, canvas = document.createElement("canvas"), x = canvas.getContext("2d");
    canvas.width = W; canvas.height = H;
    var style = getComputedStyle(card), family = getComputedStyle(page.querySelector(".tz-text")).fontFamily;
    x.fillStyle = "#0b1626"; x.fillRect(0, 0, W, H);
    var L = 44, T = 78, R = W - 44, B = H - 170, r = 68, cut = B - 150;
    x.fillStyle = style.backgroundColor;
    x.beginPath(); x.moveTo(L + r, T);
    x.arcTo(R, T, R, B, r); x.arcTo(R, B, L, B, r); x.arcTo(L, B, L, T, r); x.arcTo(L, T, R, T, r); x.fill();
    x.fillStyle = "#0b1626";
    [L, R].forEach(function (px) { x.beginPath(); x.arc(px, cut, 46, 0, 7); x.fill(); });
    x.save(); x.globalAlpha = .35; x.strokeStyle = style.color; x.lineWidth = 4; x.setLineDash([18, 14]);
    x.beginPath(); x.moveTo(L + 80, cut); x.lineTo(R - 80, cut); x.stroke(); x.restore();
    x.fillStyle = style.color; x.textAlign = "center"; x.textBaseline = "middle"; x.direction = EN ? "ltr" : "rtl";
    var parts = Array.prototype.map.call(page.children, function (el) {
      var c = el.cloneNode(true);
      c.querySelectorAll("br").forEach(function (b) { b.replaceWith("\n"); });
      return c.textContent;
    }).join("\n\n").split("\n");
    var size = 64, lines;
    var wrap = function () {
      x.font = "400 " + size + "px " + family;
      lines = [];
      parts.forEach(function (p) {
        var line = "";
        p.split(/\s+/).forEach(function (w) {
          var next = line ? line + " " + w : w;
          if (line && x.measureText(next).width > W - 230) { lines.push(line); line = w; }
          else line = next;
        });
        lines.push(line);
      });
    };
    wrap();
    while (lines.length * size * 1.9 > 1370 && size > 24) { size -= 2; wrap(); }
    var step = size * 1.9, y = (T + cut) / 2 - (lines.length - 1) * step / 2;
    lines.forEach(function (l, i) { x.fillText(l, W / 2, y + i * step); });
    // القسم السفلي: اسم الموقع والتاريخ فقط
    x.direction = "ltr"; x.font = "700 31px " + family;
    x.fillText("shoroogmi.com", W / 2, cut + 62);
    x.direction = EN ? "ltr" : "rtl"; x.globalAlpha = .85; x.font = "400 26px " + family;
    x.fillText(tzDates(card.dataset.ts).join(" · "), W / 2, cut + 108);
    return canvas.toDataURL("image/png");
  }

  // دائرة تفتح بطاقاتها متتابعة كحالات الواتساب: الأقدم أولًا، و١٠ ثوانٍ لكل بطاقة
  function player(btn, dlg, wanted) {
    var live = [];
    dlg.querySelectorAll(".tz-card").forEach(function (c) {
      if (wanted(c)) live.unshift(c); else c.hidden = true;
    });
    if (!live.length) return false;
    btn.hidden = false;
    var slides = [], from, at = 0, timer, left = 0, since = 0, downAt = 0, held = false;
    live.forEach(function (c) {
      c.querySelectorAll(".tz-page").forEach(function (p) { slides.push([c, p]); });
    });
    // الدائرة مقطّعة بعدد البطاقات كحالات الواتساب
    var ring = btn.querySelector(".tz-ring"), n = slides.length, gap = n > 1 ? Math.min(9, 120 / n) : 0;
    ring.classList.add("tz-seg");
    ring.insertAdjacentHTML("beforeend", '<svg class="tz-arcs" viewBox="0 0 108 108" aria-hidden="true"><circle cx="54" cy="54" r="52.5" pathLength="360"' +
      (gap ? ' stroke-dasharray="' + (360 / n - gap) + " " + gap + '" stroke-dashoffset="' + (-gap / 2) + '"' : "") + ' transform="rotate(-90 54 54)"/></svg>');
    live.forEach(function (c) {
      c.insertAdjacentHTML("afterbegin", '<div class="tz-segs tz-timed" aria-hidden="true">' + "<i></i>".repeat(slides.length) +
        '</div>' + tzStub(c.dataset.ts));
    });
    // يصغّر الخط في النص الطويل حتى تبقى كل البطاقات بالشكل نفسه ولا يُقص شيء
    function fit(page) {
      var text = page.querySelector(".tz-text");
      text.style.fontSize = "";
      var size = parseFloat(getComputedStyle(text).fontSize);
      var over = function () {
        var last = page.lastElementChild.getBoundingClientRect(), first = page.firstElementChild.getBoundingClientRect();
        return Math.max(page.scrollHeight, last.bottom - first.top) > page.clientHeight + 1;
      };
      while (over() && size > 12) text.style.fontSize = --size + "px";
      page.scrollTop = 0;
    }
    function refit() { if (dlg.open && slides[at]) fit(slides[at][1]); }
    function run(ms) {
      clearTimeout(timer);
      left = ms;
      since = Date.now();
      timer = setTimeout(function () { show(at + 1); }, ms);
    }
    // الضغط المطوّل يوقف الوقت حتى يرفع القارئ إصبعه، كحالات الواتساب
    function pause() {
      clearTimeout(timer);
      left = Math.max(0, left - (Date.now() - since));
      dlg.classList.add("tz-paused");
    }
    // وتمرير الإصبع أفقيًا: نحو اليسار للبطاقة السابقة، ونحو اليمين للتالية
    function resume(e) {
      if (!downAt) return;
      var dx = e.clientX - from[0], dy = e.clientY - from[1];
      if (e.type === "pointerup" && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
        held = true;
        show(dx < 0 ? at - 1 : at + 1);
        return;
      }
      held = Date.now() - downAt > 250;
      downAt = 0;
      dlg.classList.remove("tz-paused");
      if (dlg.open) run(left);
    }
    // حفظ البطاقة المعروضة صورةً: نافذة المشاركة في الجوال، وإلا تُعرض الصورة لحفظها بالضغط المطوّل
    function unshare() {
      var o = dlg.querySelector(".tz-share");
      if (o) o.remove();
      if (dlg.open) { dlg.classList.remove("tz-paused"); run(left); }
    }
    // لا يُحسب إلا الحفظ الفعلي: إتمام قائمة المشاركة أو زر «تنزيل»، لا مجرد الضغط ولا الإلغاء
    function saved() {
      var card = slides[at][0];
      counter("hit", dlKey(card)).then(function (v) { showDl(card, v); });
      var old = dlg.querySelector(".tz-toast");
      if (old) old.remove();
      dlg.insertAdjacentHTML("beforeend", '<p class="tz-toast" role="status">' + tr("تم اقتطاع التذكرة!", "Ticket torn off!") + '</p>');
      var t = dlg.querySelector(".tz-toast");
      setTimeout(function () { t.remove(); }, 2500);
    }
    function preview(url) {
      dlg.insertAdjacentHTML("beforeend", '<div class="tz-share"><img alt="' + tr("صورة التذكرة", "Ticket image") + '"><p>' + tr("اضغط مطولًا على الصورة لحفظها", "Press and hold the image to save it") + '</p><a download="tazkira.png">' + tr("تنزيل", "Download") + '</a><button type="button">' + tr("رجوع", "Back") + '</button></div>');
      var o = dlg.querySelector(".tz-share");
      o.querySelector("img").src = o.querySelector("a").href = url;
    }
    function save() {
      var url = tzImage(slides[at][0], slides[at][1]), file = null;
      pause();
      try {
        var bin = atob(url.split(",")[1]), buf = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
        file = new File([buf], "tazkira.png", { type: "image/png" });
      } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file] }).then(function () { unshare(); saved(); }, function (e) { if (e.name === "AbortError") unshare(); else preview(url); });
      } else preview(url);
    }
    function show(i) {
      var old = dlg.querySelector(".tz-share");
      if (old) old.remove();
      clearTimeout(timer);
      downAt = 0;
      dlg.classList.remove("tz-paused");
      if (i >= slides.length) { dlg.close(); return; }
      at = Math.max(0, i);
      var card = slides[at][0];
      live.forEach(function (c) { c.hidden = c !== card; });
      slides.forEach(function (s) { s[1].hidden = s[1] !== slides[at][1]; });
      card.querySelectorAll(".tz-segs i").forEach(function (s, k) {
        s.className = "";
        void s.offsetWidth; // يعيد تشغيل شريط الوقت من أوله
        s.className = k < at ? "on" : k === at ? "run" : "";
      });
      fit(slides[at][1]);
      counter("get", dlKey(card)).then(function (v) { showDl(card, v); });
      counter("hit", "tz-views").then(showViews);
      run(SECONDS * 1000);
      requestAnimationFrame(refit);
      if (document.fonts) document.fonts.ready.then(refit);
    }
    window.addEventListener("resize", refit);
    dlg.addEventListener("pointerdown", function (e) {
      held = false;
      if (e.button || e.target.closest(".tz-close, .tz-save, .tz-share")) return;
      downAt = Date.now();
      from = [e.clientX, e.clientY];
      pause();
    });
    window.addEventListener("pointerup", resume);
    window.addEventListener("pointercancel", resume);
    dlg.addEventListener("contextmenu", function (e) { if (e.target.tagName !== "IMG") e.preventDefault(); });
    var key = live[live.length - 1].dataset.ts;
    try { if (localStorage.getItem("tz-seen-" + key)) btn.classList.add("seen"); } catch (e) {}
    btn.addEventListener("click", function () {
      dlg.showModal();
      show(0);
      btn.classList.add("seen");
      try { localStorage.setItem("tz-seen-" + key, "1"); } catch (e) {}
    });
    dlg.addEventListener("click", function (e) {
      if (e.target.closest(".tz-close")) dlg.close();
      else if (e.target.closest(".tz-share")) {
        if (e.target.closest("button")) unshare();
        else if (e.target.closest("a")) setTimeout(function () { unshare(); saved(); }, 300); // بعد أن يبدأ التنزيل
      }
      else if (e.target.closest(".tz-save")) save();
      else if (!held) show(at + 1);
      held = false;
    });
    dlg.addEventListener("close", function () { clearTimeout(timer); var o = dlg.querySelector(".tz-share"); if (o) o.remove(); });
    return true;
  }

  // الجديدة: تذاكر آخر يوم نُشر فيه، ولم تتجاوز ٢٤ ساعة. وما سواها من المنشور ينتقل فورًا إلى «تذاكر قديمة»
  var latest = "";
  document.querySelectorAll(".tz-card").forEach(function (c) {
    var d = c.dataset.ts.slice(0, 10);
    if (age(c) >= 0 && d > latest) latest = d;
  });
  function current(c) { return age(c) >= 0 && age(c) < DAY && c.dataset.ts.slice(0, 10) === latest; }

  var days = document.querySelectorAll(".tz-day"), shown = 0;
  days.forEach(function (d) {
    if (player(d.querySelector(".tz-status"), d.querySelector(".tz-dialog"), function (c) { return age(c) >= 0 && !current(c); })) {
      d.hidden = false;
      shown++;
    }
  });
  var empty = document.querySelector(".tz-empty");
  if (empty) empty.hidden = shown > 0;

  var btn = document.querySelector(".tz-bar .tz-status");
  if (btn && player(btn, document.querySelector(".tz-bar .tz-dialog"), current)) {
    btn.tzOpen = true;
    if (location.hash === "#tazkira") btn.click();
  }
})();

// ---------- «مقال اليوم»: يظهر ٢٤ ساعة من وقت نشره، ثم يختفي من الرئيسية (ويبقى في المقالات) ----------
(function () {
  var box = document.querySelector(".today-article");
  if (!box) return;
  var DAY = 864e5, now = Date.now(), shown = 0;
  box.querySelectorAll(".today-item").forEach(function (item) {
    var age = now - Date.parse(item.dataset.ts);
    if (age >= 0 && age < DAY) { item.hidden = false; shown++; }
  });
  box.querySelector(".today-list").hidden = !shown;
  box.querySelector(".today-empty").hidden = shown > 0;
})();
