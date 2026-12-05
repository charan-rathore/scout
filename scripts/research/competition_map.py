#!/usr/bin/env python3
"""
Reproducible map of public Build for Bharat (Scaler x Wispr Flow, "India Runs on Voice") repositories.

Method, so anyone can rerun it and get comparable numbers:
1. Run every query in QUERIES through `gh search repos` (GitHub's repository search; results drift over time, so the raw
   results are written next to the output with the date).
2. Keep a repository only if its name, description or README first 4 KB mentions the hackathon (HACKATHON regex). A repo that
   only mentions Wispr is NOT kept.
3. Classify each kept repository by the FIRST matching rule in RULES, applied to name + description + README head.
   Order matters and is part of the method. Anything that matches no rule is "other".
4. Print counts per class (they always sum to the number kept) and write CSV + JSON.

Usage: python3 scripts/research/competition_map.py OUT_DIR   (needs an authenticated `gh`)
"""
import csv, datetime, json, re, subprocess, sys, pathlib

QUERIES = [
    '"Build for Bharat"', '"India Runs on Voice"', 'scaler wispr', 'wispr flow hackathon', 'build-for-bharat',
    'wispr small business', 'wispr kirana', 'wispr shop voice', 'wispr reel', 'wispr marketing', 'wispr seller',
    'wispr artisan', 'wispr commerce', 'scaler hackathon voice india 2026', 'voice reel hinglish', 'voice to reel india',
    'wispr whatsapp business', 'wispr customer', 'wispr growth', 'wispr sales',
]
# Must name this event, not ONDC's 2024 "Build for Bharat": Wispr or "India Runs on Voice" has to appear.
HACKATHON = re.compile(r"india runs on voice|scaler\s*[x×&]\s*wispr|wispr\s*(flow)?\s*[x×&]\s*scaler|(build[\s-]*for[\s-]*bharat|scaler|hackathon).{0,80}wispr|wispr.{0,80}(build[\s-]*for[\s-]*bharat|scaler|hackathon)", re.I | re.S)
# Repositories found by hand (search did not return them); listed so the map is complete and the addition is visible.
SEEDS = ["Ayushbajpai19/one-take-reel-bharat", "Tharnikaa/Speak2Sell", "Ramp1024/businessdost", "charan-rathore/scout"]
# (class, regex) in priority order. "demand" = helps a business get customers (content, ads, listings, outreach, reviews).
RULES = [
    ("demand: reels / video / marketing content", r"\breels?\b|marketing|advert|promot|poster|campaign|instagram|social media|content creat"),
    ("demand: listings / catalog / selling online", r"listing|catalog|catalogue|ondc|marketplace|sell online|storefront|e-?commerce|speak.?2.?sell|seller"),
    ("operations: ledger / khata / bookkeeping", r"ledger|khata|bahi|udhaar|udhar|bookkeep|accounting|daybook|hisaab|hisab"),
    ("operations: inventory / orders / billing / sales calls", r"inventor|stock|order|billing|invoice|\bbill\b|pos\b|point of sale|quote"),
    ("finance: credit / loans / schemes / tax", r"credit|loan|insurance|scheme|gst|tax|tender|subsid"),
    ("health", r"health|asha|clinic|doctor|patient|medic"),
    ("civic / government / legal", r"civic|grievance|complaint|nagrik|government|legal|rights|rti|panchayat|arzi"),
    ("education / literacy", r"tutor|learn|educat|student|literacy|school|exam"),
    ("agriculture", r"farm|kisan|crop|agri|mandi"),
    ("accessibility", r"blind|visually|deaf|disab|accessib"),
]

def gh(args):
    return subprocess.run(["gh", *args], check=True, capture_output=True, text=True).stdout

def readme_head(full):
    """First 4 KB of the README from raw.githubusercontent.com (public repos; no API scope needed). Empty if there is none."""
    for name in ("README.md", "readme.md", "README.MD", "Readme.md", "README"):
        r = subprocess.run(["curl", "-sf", "--max-time", "20", f"https://raw.githubusercontent.com/{full}/HEAD/{name}"], capture_output=True)
        if r.returncode == 0 and r.stdout:
            return r.stdout[:4096].decode("utf-8", "ignore")
    return ""

def main(out_dir):
    out = pathlib.Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    raw = {}
    for q in QUERIES:
        for r in json.loads(gh(["search", "repos", q, "--limit", "100", "--json", "fullName,description,url,updatedAt,stargazersCount,createdAt"])):
            raw.setdefault(r["fullName"], r)
    for full in SEEDS:
        if full not in raw:
            raw[full] = {"fullName": full, "description": "", "url": f"https://github.com/{full}", "updatedAt": "", "stargazersCount": 0, "createdAt": "", "seed": True}
    kept = []
    for full, r in sorted(raw.items()):
        head = readme_head(full)
        name = full.split("/", 1)[1]  # the owner's name is not evidence of what the repo does
        text = " ".join([name, r.get("description") or "", head])
        if not HACKATHON.search(text) and not r.get("seed"):
            continue
        cls = next((name for name, rx in RULES if re.search(rx, text, re.I)), "other")
        kept.append({**r, "class": cls, "readme_head": head[:600].replace("\n", " ")})
    today = datetime.date.today().isoformat()
    (out / f"raw-search-{today}.json").write_text(json.dumps(raw, indent=1))
    with open(out / f"repos-{today}.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["fullName", "class", "description", "url", "createdAt", "updatedAt", "stargazersCount"], extrasaction="ignore")
        w.writeheader(); w.writerows(kept)
    counts = {}
    for k in kept: counts[k["class"]] = counts.get(k["class"], 0) + 1
    print(f"searched {len(QUERIES)} queries, {len(raw)} unique repos, {len(kept)} mention the hackathon ({today})")
    for name, n in sorted(counts.items(), key=lambda x: -x[1]): print(f"{n:4d}  {name}")
    assert sum(counts.values()) == len(kept)
    for k in kept:
        if k["class"].startswith("demand"): print("DEMAND", k["fullName"], "seed" if k.get("seed") else "", "|", (k.get("description") or "")[:110])

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "docs/research/competition")
