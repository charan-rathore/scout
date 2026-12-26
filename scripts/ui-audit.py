"""Adversarial UI walk: every page, both widths, every visible control.

    python3 scripts/ui-audit.py <base-url> <out-dir> [--lookup "Shop, Area, City"]

For each page at 1440 x 900 and 390 x 844 it records:
  - covered: a control whose centre is under another element, so a click lands elsewhere
  - offscreen: a control wider than, or sticking out of, the viewport
  - overlap: two headings/controls/paragraphs that intersect without one holding the other
  - dead: a control Playwright cannot click (trial click fails)
  - errors: page errors and console errors
and saves a full-page screenshot. With --lookup it also runs one shop lookup on the landing page and audits the report.
Exit code 1 when anything is found, so CI can gate on it. Run it at the start of every session (see CLAUDE.md).
"""
import json, os, sys
from playwright.sync_api import sync_playwright

PAGES = ["/", "/how", "/app/sign-in", "/app", "/app/profile", "/app/storyboard", "/app/outreach", "/app/offer", "/app/onboarding", "/app/account"]
SIZES = [(1440, 900), (390, 844)]
CONTROLS = ":is(a[href], button, [role=button], input:not([type=hidden]), select, textarea, summary):not(.skip):not(.say-row *)"

PROBE = """(sel) => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && !e.closest('[aria-hidden=true],[inert],.say-row,.sr-only') && !e.matches('.skip'); };
  const name = (e) => (e.getAttribute('aria-label') || e.innerText || e.value || (e.getAttribute('href') ? 'EMPTY LINK ' + e.getAttribute('href') : e.tagName)).trim().replace(/\\s+/g,' ').slice(0, 48);
  const tag = (e) => e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).slice(0,2).join('.') : '');
  const out = { covered: [], offscreen: [], overlap: [] }; const W = innerWidth;
  const ctrls = [...document.querySelectorAll(sel)].filter(vis);
  for (const e of ctrls) {
    const r = e.getBoundingClientRect();
    if (r.right > W + 1 || r.left < -1) out.offscreen.push(`${name(e)} [${tag(e)}] x ${Math.round(r.left)}..${Math.round(r.right)}`);
    const y = r.top + r.height / 2, x = Math.min(Math.max(r.left + r.width / 2, 1), W - 1);
    if (y < 0 || y > innerHeight) continue;            // only judge what is on screen now
    const hit = document.elementFromPoint(x, y);
    if (hit && hit !== e && !e.contains(hit) && !hit.contains(e) && !(e.tagName==='INPUT' && hit.tagName==='LABEL'))
      out.covered.push(`${name(e)} [${tag(e)}] under ${tag(hit)} "${name(hit)}"`);
  }
  const blocks = [...document.querySelectorAll('h1,h2,h3,h4,p,button,a[href],label,figcaption,li > span,input')].filter(vis)
    .filter(e => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
  for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
    const a = blocks[i], b = blocks[j]; if (a.contains(b) || b.contains(a)) continue;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const ix = Math.min(p.right, q.right) - Math.max(p.left, q.left), iy = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (ix > 6 && iy > 6 && ix * iy > 0.15 * Math.min(p.width * p.height, q.width * q.height))
      out.overlap.push(`"${name(a)}" [${tag(a)}] x "${name(b)}" [${tag(b)}]`);
  }
  return out;
}"""


def audit(page, label, report):
    found = {"covered": set(), "offscreen": set(), "overlap": set(), "dead": set()}
    h = page.evaluate("document.documentElement.scrollHeight")
    y = 0
    while True:  # walk the page a screen at a time so sticky bars and late layers are judged where they sit
        page.evaluate(f"scrollTo(0,{y})"); page.wait_for_timeout(350)
        r = page.evaluate(PROBE, CONTROLS)
        for k in ("covered", "offscreen", "overlap"): found[k].update(r[k])
        y += 700
        if y >= h or y > 12000: break
    page.evaluate("scrollTo(0,0)"); page.wait_for_timeout(200)
    ctrls = page.locator(CONTROLS)
    for i in range(min(ctrls.count(), 120)):
        c = ctrls.nth(i)
        try:
            if not c.is_visible(): continue
            c.click(trial=True, timeout=1500)
        except Exception as e:
            msg = str(e).splitlines()[0][:90]
            try: nm = (c.get_attribute("aria-label") or c.inner_text(timeout=300) or "").strip()[:40]
            except Exception: nm = "?"
            found["dead"].add(f"{nm}: {msg}")
    report[label] = {k: sorted(v) for k, v in found.items()}


def main():
    base, out = sys.argv[1].rstrip("/"), sys.argv[2]
    lookup = sys.argv[sys.argv.index("--lookup") + 1] if "--lookup" in sys.argv else None
    os.makedirs(out, exist_ok=True)
    report, total = {}, 0
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox"])
        for w, hgt in SIZES:
            for path in PAGES:
                pg = b.new_page(viewport={"width": w, "height": hgt})
                errs = []
                pg.on("pageerror", lambda e: errs.append(str(e)[:160]))
                pg.on("console", lambda m: m.type == "error" and errs.append(m.text[:160]))
                label = f"{w} {path}"
                try:
                    resp = pg.goto(base + path, wait_until="networkidle", timeout=30000)
                    pg.wait_for_timeout(1200)
                    audit(pg, label, report)
                    report[label]["status"] = resp.status if resp else None
                    report[label]["landed"] = pg.url.replace(base, "")
                    pg.screenshot(path=f"{out}/{w}{path.replace('/', '_') or '_root'}.png", full_page=True)
                except Exception as e:
                    report[label] = {"crash": str(e)[:200]}
                report[label]["errors"] = sorted(set(errs))
                pg.close()
            if lookup:
                pg = b.new_page(viewport={"width": w, "height": hgt})
                try:
                    pg.goto(base + "/", wait_until="networkidle")
                    box = pg.get_by_label("Your shop's name and area, or its Google Maps link")
                    box.fill(lookup); box.press("Enter")
                    pg.locator(".move-card").first.wait_for(timeout=90000); pg.wait_for_timeout(2500)
                    audit(pg, f"{w} report", report)
                except Exception as e:
                    report[f"{w} report"] = {"crash": str(e)[:200]}
                pg.screenshot(path=f"{out}/{w}_report.png", full_page=True)
                pg.close()
        b.close()
    for label, r in report.items():
        n = sum(len(r.get(k, [])) for k in ("covered", "offscreen", "overlap", "dead", "errors")) + (1 if "crash" in r else 0)
        total += n
        print(f"\n== {label}  ({n} issues){'  -> ' + r.get('landed','') if r.get('landed') not in (None, label.split(' ',1)[1]) else ''}")
        for k in ("crash", "covered", "offscreen", "overlap", "dead", "errors"):
            v = r.get(k)
            if not v: continue
            for item in ([v] if isinstance(v, str) else v)[:12]: print(f"  {k:9} {item}")
    json.dump(report, open(f"{out}/ui-audit.json", "w"), indent=1)
    print(f"\n{total} issues; screenshots and ui-audit.json in {out}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
