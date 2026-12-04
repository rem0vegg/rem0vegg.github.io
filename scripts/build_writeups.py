#!/usr/bin/env python3
"""Build the on-site writeups from a clone of https://github.com/rem0vegg/writeups.

    python scripts/build_writeups.py --src <path-to-clone>

Writes:
  writeups/<slug>.html        one page per writeup (markdown rendered to HTML)
  writeups/assets/<name>.webp screenshots, resized and re-encoded
  index.html                  the whole <section id="writeups"> is regenerated

Requires: markdown, Pillow.
"""
import argparse
import html
import re
import sys
import urllib.parse
from pathlib import Path

import markdown
from PIL import Image

SITE = Path(__file__).resolve().parent.parent
OUT = SITE / "writeups"
ASSETS = OUT / "assets"
REPO_URL = "https://github.com/rem0vegg/writeups"
IMG_MAX_W = 1200   # measured: knee of size vs PSNR curve (see notes in the commit message)
IMG_QUALITY = 80

# folder under 2026/ -> (slug, display name, year). Order here is the default listing order.
EVENTS = {
    "RISETHERANGER2": ("rtr2-2026", "RISE THE RANGER 2", "2026"),
    "REGEN2026": ("petir-quals-2026", "PETIR Quals", "2026"),
    "ITFEST2026": ("itfest-2026", "ITFEST", "2026"),
    "GCW2026": ("gcw-2026", "GCW 2.0 CTF Qualifier", "2026"),
    "BITSCTF": ("bits-ctf-2026", "BITS CTF", "2026"),
    "ACECTF2026": ("ace-ctf-2026", "ACE CTF", "2026"),
}
CATS = {
    "forensics": "Forensics", "crypto": "Crypto", "web": "Web", "reverse": "Reverse",
    "misc": "Misc", "osint": "OSINT",
    "stage-1": "Incident Response", "stage-2": "Incident Response", "stage-3": "Incident Response",
}
DIFF_RANK = {"baby": 1, "easy": 2, "medium": 3, "hard": 4, "stage 1": 5, "stage 2": 6, "stage 3": 7}
SORTS = [("event", "Event"), ("difficulty", "Difficulty"), ("category", "Category"), ("title", "Title A–Z")]


def slugify(text):
    text = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return text or "writeup"


def collect(src):
    items = []
    for path in sorted((Path(src) / "2026").rglob("*.md")):
        if path.name == "readme.md":
            continue
        rel = path.relative_to(Path(src)).as_posix()
        parts = rel.split("/")
        event_key = parts[1]
        if event_key not in EVENTS:
            print("skip (unknown event folder):", rel)
            continue
        ev_slug, ev_name, ev_year = EVENTS[event_key]
        stem = path.stem
        h1 = next((ln[2:].strip() for ln in path.read_text(encoding="utf-8").splitlines() if ln.startswith("# ")), stem)
        diff = None
        m = re.search(r"\s-\s(baby|easy|medium|hard)$", stem)
        if m:
            diff, stem = m.group(1), stem[: m.start()]
        m = re.search(r"\|\s*(baby|easy|medium|hard)\s*$", h1)
        if m:
            diff, h1 = m.group(1), h1[: m.start()].strip()
        if event_key == "RISETHERANGER2":
            sub = parts[2]
            diff = "stage " + sub.split("-")[1]
            cat = "Incident Response"
            title = h1.replace("Operation ", "")
        else:
            cat = CATS[parts[2]]
            title = h1
        items.append({
            "path": path, "rel": rel, "event_key": event_key, "event_slug": ev_slug,
            "event_name": ev_name, "year": ev_year, "cat": cat, "diff": diff, "title": title,
            "slug": f"{ev_slug}-{slugify(title)}",
        })
    slugs = [i["slug"] for i in items]
    dup = {s for s in slugs if slugs.count(s) > 1}
    if dup:
        sys.exit(f"duplicate slugs: {sorted(dup)}")
    return items


def default_order(items):
    ev_index = {k: n for n, k in enumerate(EVENTS)}
    return sorted(items, key=lambda i: (ev_index[i["event_key"]], i["title"].lower()))


def convert_image(src_file, used):
    """Resize and re-encode a screenshot into writeups/assets; return (web path, width, height)."""
    name = slugify(src_file.stem) + ".webp"
    dst = ASSETS / name
    prev = used.get(name)
    if prev and prev != src_file:
        sys.exit(f"asset name clash: {src_file} vs {prev}")
    used[name] = src_file
    im = Image.open(src_file).convert("RGB")
    if im.width > IMG_MAX_W:
        im = im.resize((IMG_MAX_W, round(im.height * IMG_MAX_W / im.width)), Image.LANCZOS)
    if not dst.exists() or dst.stat().st_mtime < src_file.stat().st_mtime:
        im.save(dst, "WEBP", quality=IMG_QUALITY, method=6)
    return f"assets/{name}", im.width, im.height


def render_body(item, used):
    text = item["path"].read_text(encoding="utf-8")
    body_md = re.sub(r"^# .*\n", "", text, count=1, flags=re.M)
    raw = markdown.markdown(body_md, extensions=["fenced_code", "tables", "sane_lists"])
    counter = {"n": 0}

    def fix_img(m):
        src = html.unescape(m.group(1))
        counter["n"] += 1
        alt = f"Screenshot {counter['n']} from the {item['title']} writeup"
        if src.startswith(("http://", "https://")):
            return f'<img src="{html.escape(src)}" alt="{html.escape(alt)}" loading="lazy" decoding="async">'
        local = (item["path"].parent / urllib.parse.unquote(src)).resolve()
        if not local.exists():
            print("  missing image:", item["rel"], src)
            return ""
        web, w, h = convert_image(local, used)
        return (f'<img src="{web}" alt="{html.escape(alt)}" width="{w}" height="{h}" '
                f'loading="lazy" decoding="async">')

    body = re.sub(r'<img alt="[^"]*" src="([^"]+)" ?/?>', fix_img, raw)
    body = re.sub(r"<img alt=\"[^\"]*\" src=\"([^\"]+)\" ?/?>", fix_img, body)  # second pass: none expected
    return body, counter["n"]


PAGE_HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | Writeup · Gregorius Ramothy</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#14213d">
<meta name="color-scheme" content="dark">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../assets/css/style.css">
<script>document.documentElement.classList.add("js");</script>
<script src="../assets/js/main.js" defer></script>
</head>
<body>

<a class="skip-link" href="#content">Skip to content</a>
<div class="progress" aria-hidden="true"></div>

<nav class="site-nav" aria-label="Primary">
  <div class="wrap nav-inner">
    <button class="menu-btn" id="menu-toggle" aria-label="Menu" aria-expanded="false" aria-controls="nav-links">
      <span></span><span></span>
    </button>
    <div class="links" id="nav-links">
      <a href="../index.html#experience">Experience</a>
      <a href="../index.html#achievements">Achievements</a>
      <a href="../index.html#writeups" aria-current="true">Writeups</a>
      <a href="../index.html#skills">Skills</a>
      <a href="../index.html#contact">Contact</a>
    </div>
  </div>
</nav>

<main id="content">
"""

PAGE_FOOT = """</main>

<footer class="site-footer">
  <div class="wrap">
    <span>© <span id="year">2026</span> Gregorius Ramothy Lumban Raja</span>
    <span>Jakarta, Indonesia</span>
    <a href="../index.html#top">Top ↑</a>
  </div>
</footer>

</body>
</html>
"""


def page(item, body, n_imgs, prev_item, next_item):
    diff = f'<span class="wu-diff">{html.escape(item["diff"])}</span>' if item["diff"] else ""
    pager = []
    if prev_item:
        pager.append(f'<a class="wu-pager-link wu-prev" href="{prev_item["slug"]}.html"><span>← Previous</span>{html.escape(prev_item["title"])}</a>')
    else:
        pager.append('<span></span>')
    if next_item:
        pager.append(f'<a class="wu-pager-link wu-next" href="{next_item["slug"]}.html"><span>Next →</span>{html.escape(next_item["title"])}</a>')
    else:
        pager.append('<span></span>')
    head = PAGE_HEAD.format(
        title=html.escape(item["title"]),
        desc=html.escape(f'{item["cat"]} writeup from {item["event_name"]} {item["year"]}.'),
    )
    article = f"""<article class="wu-page wrap">
  <p class="wu-back"><a href="../index.html#writeups">← All writeups</a></p>
  <header class="wu-page-head">
    <p class="label">{html.escape(item["event_name"])} · {item["year"]}</p>
    <h1>{html.escape(item["title"])}</h1>
    <div class="wu-meta">
      <span class="wu-cat">{html.escape(item["cat"])}</span>{diff}
    </div>
  </header>
  <div class="wu-body">
{body}
  </div>
  <nav class="wu-pager" aria-label="Writeups">
    {pager[0]}
    {pager[1]}
  </nav>
  <p class="wu-source">Source: <a href="{REPO_URL}/blob/main/{urllib.parse.quote(item["rel"])}" target="_blank" rel="noopener noreferrer">view the markdown on GitHub ↗</a></p>
</article>
"""
    return head + article + PAGE_FOOT


def section_html(items):
    """The whole <section id="writeups"> block."""
    total = len(items)
    counts = {}
    for i in items:
        slug = i["cat"].lower().replace(" ", "-")
        counts[slug] = counts.get(slug, 0) + 1
    labels = {v.lower().replace(" ", "-"): v for v in CATS.values()}
    chips = [f'          <button type="button" data-filter="all" aria-pressed="true">All <span>{total}</span></button>']
    for slug, n in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])):
        chips.append(f'          <button type="button" data-filter="{slug}" aria-pressed="false">{html.escape(labels[slug])} <span>{n}</span></button>')
    sort_opts = "\n".join(
        f'            <option value="{v}"{" selected" if v == "event" else ""}>{html.escape(t)}</option>' for v, t in SORTS)

    cards = []
    for i in default_order(items):
        diff = f'<span class="wu-diff">{html.escape(i["diff"])}</span>' if i["diff"] else ""
        cards.append(
            f'          <li class="wu" data-cat="{i["cat"].lower().replace(" ", "-")}" '
            f'data-event="{list(EVENTS).index(i["event_key"])}" '
            f'data-diff="{DIFF_RANK.get(i["diff"], 99)}" '
            f'data-title="{html.escape(i["title"].lower(), quote=True)}" '
            f'data-catname="{html.escape(i["cat"].lower(), quote=True)}">\n'
            f'            <a class="wu-link" href="writeups/{i["slug"]}.html">\n'
            f'              <span class="wu-meta"><span class="wu-cat">{html.escape(i["cat"])}</span>{diff}</span>\n'
            f'              <span class="wu-title">{html.escape(i["title"])}</span>\n'
            f'              <span class="wu-event">{html.escape(i["event_name"])} · {i["year"]}</span>\n'
            f'            </a>\n'
            f'          </li>')

    return f'''<section id="writeups">
  <div class="wrap">
    <div class="section-head">
      <p class="label reveal">03 · Writeups</p>
      <h2 class="reveal">Writeups.</h2>
      <p class="wu-lead reveal">{total} walkthroughs from six CTFs and competitions, mostly forensics. Read them here, or view the source on <a href="{REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>.</p>
    </div>

    <div class="wu-toolbar reveal">
      <div class="wu-filters" role="group" aria-label="Filter writeups by category">
{chr(10).join(chips)}
      </div>
      <label class="wu-sort">
        <span>Sort</span>
        <select id="wu-sort">
{sort_opts}
        </select>
      </label>
      <p class="wu-count" aria-live="polite"></p>
    </div>

    <ul class="wu-grid reveal" id="wu-grid">
{chr(10).join(cards)}
    </ul>

    <div class="wu-more-wrap">
      <button type="button" class="btn wu-more" aria-expanded="false" aria-controls="wu-grid">Show all</button>
    </div>
  </div>
</section>
'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", required=True, help="path to a clone of rem0vegg/writeups")
    args = ap.parse_args()

    items = collect(args.src)
    OUT.mkdir(exist_ok=True)
    ASSETS.mkdir(exist_ok=True)
    used = {}
    ordered = default_order(items)
    total_imgs = 0
    for idx, item in enumerate(ordered):
        body, n = render_body(item, used)
        total_imgs += n
        prev_item = ordered[idx - 1] if idx > 0 else None
        next_item = ordered[idx + 1] if idx + 1 < len(ordered) else None
        (OUT / f"{item['slug']}.html").write_text(page(item, body, n, prev_item, next_item), encoding="utf-8", newline="\n")

    # keep only the assets this build references
    for f in ASSETS.glob("*.webp"):
        if f.name not in used:
            f.unlink()

    index = SITE / "index.html"
    text = index.read_text(encoding="utf-8")
    start = text.index('<section id="writeups">')
    end = text.index("</section>", start) + len("</section>\n")
    text = text[:start] + section_html(items) + text[end:]
    index.write_text(text, encoding="utf-8", newline="\n")

    print(f"pages: {len(items)}  images: {len(used)} files ({total_imgs} refs)")


if __name__ == "__main__":
    main()
