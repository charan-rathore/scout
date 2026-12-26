#!/usr/bin/env python3
"""Design-token audit: counts the literals that escaped the design tokens.

Usage: python3 scripts/css-audit.py 'apps/web/src/styles/*.css' [more globs]
Lines that define a custom property (`--name: value;`) are the tokens themselves and are not counted.
Budgets (see docs/design/DESIGN.md): colour literals <= 20, font sizes <= 10, radii <= 6, every loop has a reduced-motion path,
and a duration over 300 ms only on a scroll-story beat, a reveal of a large element or an ambient loop.
"""
import collections, glob, re, sys

files = [f for p in sys.argv[1:] for f in glob.glob(p, recursive=True) if "node_modules" not in f]
if not files:
    sys.exit("No CSS files matched. Pass a CSS file or glob from the repository root.")
lines = [ln for f in files for ln in open(f, encoding="utf-8").read().split("\n")]
used = "\n".join(ln for ln in lines if not re.match(r"\s*--[\w-]+\s*:", ln))
allcss = "\n".join(lines)
c = lambda rx, s: collections.Counter(m.lower() for m in re.findall(rx, s))
colours = c(r"#[0-9a-fA-F]{3,8}\b", used) + c(r"rgba?\([^)]*\)", used)
ms = lambda x: float(x[:-2]) if x.endswith("ms") else float(x[:-1]) * 1000
durs = [ms(x) for x in re.findall(r"(?<![\w.-])\d*\.?\d+m?s\b", allcss)]
print(f"files                     {len(files)}")
print(f"colour literals (unique)  {len(colours)}   (outside token definitions)")
sizes = set(re.findall(r'font-size:\s*([^;}]+?)\s*(?=[;}])', allcss))
radii = set(re.findall(r'border-radius:\s*([^;}]+?)\s*(?=[;}])', allcss))
print(f"font sizes (unique)       {len(sizes)}")
print(f"radii (unique)            {len(radii)}")
print(f"durations over 300 ms     {sum(d > 300 for d in durs)} of {len(durs)}")
print(f"reduced-motion blocks     {allcss.count('prefers-reduced-motion')}")
