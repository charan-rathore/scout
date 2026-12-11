#!/usr/bin/env node
// taste-lint: finds the design tells that people on X and the best design skills call out,
// in CSS, CSS modules and JSX/TSX/HTML. No dependencies; Node 18+.
//
//   node scripts/taste-lint.mjs <files or globs...>            report every finding
//   node scripts/taste-lint.mjs --ratchet HEAD <files...>      report only what got worse than git HEAD
//   node scripts/taste-lint.mjs --json ...                     machine-readable
//
// Tiers (after Hallmark's gates): "floor" never ships; "reflex" is a default a model falls into,
// fine with a written reason (a `taste-allow <rule>: <reason>` comment on the line or the one above);
// "finish" is craft detail that never blocks.
// Project settings live in .taste.json at the repo root (see DEFAULTS below).

import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, resolve, dirname, extname } from "node:path";

const DEFAULTS = {
  // files whose colours are illustration palettes or brand art, not UI
  colourAllow: [],
  // the longest a hover, press or focus response may take, in ms
  interactiveMaxMs: 300,
  // display faces the field reads as "default AI"
  defaultFaces: ["Inter", "Roboto", "Open Sans", "Poppins", "Lato", "Montserrat"],
  // set true when the project's own type is uppercase/mono by design
  allowTrackedCaps: false,
  allowMonoLabels: false,
  // project rules learned from the user's corrections (learn-taste writes these):
  // [{ "id": "no-two-button-hero", "pattern": "regex", "files": "\\.(tsx|css)$", "tier": "reflex", "says": "…", "fix": "…" }]
  banned: [],
};

const RULES = {
  "colour-literal": { tier: "reflex", says: "a raw colour outside the token block", fix: "use a token, or color-mix(in srgb, var(--token) N%, transparent)" },
  "pure-black-white": { tier: "reflex", says: "pure #000 or #fff outside the token block", fix: "tint toward the page's hue, or use --black/--white tokens with a meaning" },
  "font-size-literal": { tier: "reflex", says: "a font size that is not on the type scale", fix: "use a --t-*/--fs-* token" },
  "radius-literal": { tier: "reflex", says: "a radius that is not a token", fix: "use a --r-* token" },
  "slow-interaction": { tier: "reflex", says: "a hover/press/focus response slower than the limit", fix: "100–280 ms, ease-out; keep long durations for staged entrances" },
  "transition-all": { tier: "reflex", says: "`transition: all` animates layout and colour you did not mean to", fix: "name the properties: transform, opacity, color…" },
  "layout-transition": { tier: "reflex", says: "animating width/height/top/left makes the page reflow every frame", fix: "animate transform and opacity instead" },
  "outline-none": { tier: "floor", says: "focus outline removed with no :focus-visible style in the file", fix: "add a :focus-visible ring" },
  "vh-height": { tier: "floor", says: "`100vh` jumps on phones when the address bar moves", fix: "100dvh or 100svh (keep a vh fallback line above it)" },
  "no-reduced-motion": { tier: "floor", says: "keyframe animation with no prefers-reduced-motion rule in the file", fix: "add @media (prefers-reduced-motion: reduce) { … }" },
  "tracked-caps": { tier: "reflex", says: "small uppercase or letter-spaced label (a top AI tell)", fix: "sentence case, the body face, one step smaller, untracked" },
  "gradient-text": { tier: "reflex", says: "gradient-filled text", fix: "solid ink; weight or a display face for emphasis" },
  "default-face": { tier: "reflex", says: "a default face used as the display font", fix: "a display face with a point of view" },
  "img-no-size": { tier: "floor", says: "<img> without width/height (layout shift when it loads)", fix: "set width and height, or an aspect-ratio box" },
  "inline-colour": { tier: "reflex", says: "a raw colour inside a JSX style prop", fix: "a class with a token, or a CSS variable" },
};

// ---------- small helpers
const isCss = (f) => /\.(css|scss)$/.test(f);
const isMarkup = (f) => /\.(jsx|tsx|html|vue|svelte|astro)$/.test(f);
const colourRe = /#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)|\bhsla?\([^)]*\)/g;
const lineOf = (src, idx) => src.slice(0, idx).split("\n").length;
const allowed = (lines, n, rule) => {
  const here = lines[n - 1] || "", above = lines[n - 2] || "";
  const re = new RegExp(`taste-allow\\s+${rule.replace(/[:]/g, "\\:")}\\b`);
  return re.test(here) || re.test(above);
};

function stripComments(css) {
  // keep length so indices stay valid
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

// split CSS into { selector, body, start } blocks (good enough for flat and nested-media CSS)
function blocks(css) {
  const out = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) out.push({ selector: m[1].trim(), body: m[2], start: m.index + m[1].length + 1 });
  return out;
}

function decls(body) {
  const out = [];
  const re = /(-{0,2}[a-zA-Z][\w-]*)\s*:\s*([^;]+)/g;
  let m;
  while ((m = re.exec(body))) out.push({ prop: m[1].toLowerCase(), value: m[2].trim(), at: m.index });
  return out;
}

const ms = (v) => {
  const out = [];
  const re = /(\d*\.?\d+)(ms|s)\b/g;
  let m;
  while ((m = re.exec(v))) out.push(m[2] === "s" ? parseFloat(m[1]) * 1000 : parseFloat(m[1]));
  return out;
};

// ---------- CSS checks
function lintCss(file, src, cfg) {
  const f = [];
  const lines = src.split("\n");
  const css = stripComments(src);
  const push = (rule, idx, evidence) => {
    const line = lineOf(css, idx);
    if (allowed(lines, line, rule)) return;
    f.push({ rule, line, evidence: evidence.slice(0, 120) });
  };
  const colourFileAllowed = cfg.colourAllow.some((p) => file.includes(p));
  const hasFocusVisible = /:focus-visible/.test(css);
  const hasReducedMotion = /prefers-reduced-motion/.test(css);

  for (const b of blocks(css)) {
    const interactive = /:(hover|active|focus(-visible|-within)?)\b/.test(b.selector);
    for (const d of decls(b.body)) {
      const idx = b.start + d.at;
      const isToken = d.prop.startsWith("--");
      if (!isToken && !colourFileAllowed) {
        for (const c of d.value.match(colourRe) || []) {
          if (/^#(000|000000|fff|ffffff)$/i.test(c)) push("pure-black-white", idx, `${d.prop}: ${d.value}`);
          else push("colour-literal", idx, `${d.prop}: ${d.value}`);
        }
      }
      if (!isToken && d.prop === "font-size" && !/var\(|inherit|em\b|%|calc\(\s*var/.test(d.value)) push("font-size-literal", idx, `font-size: ${d.value}`);
      if (!isToken && /^border(-[a-z-]+)?-radius$/.test(d.prop) && !/var\(|^0$|50%|999|inherit/.test(d.value)) push("radius-literal", idx, `${d.prop}: ${d.value}`);
      if ((d.prop === "transition" || d.prop === "transition-property") && /(^|,|\s)all\b/.test(d.value)) push("transition-all", idx, `${d.prop}: ${d.value}`);
      if ((d.prop === "transition" || d.prop === "transition-property") && /(^|[\s,])(width|height|top|left|right|bottom|margin[\w-]*|padding[\w-]*)\b/.test(d.value)) push("layout-transition", idx, `${d.prop}: ${d.value}`);
      if (interactive && (d.prop === "transition" || d.prop === "transition-duration")) {
        const slow = ms(d.value).filter((x) => x > cfg.interactiveMaxMs);
        if (slow.length) push("slow-interaction", idx, `${b.selector.split(",")[0]} { ${d.prop}: ${d.value} }`);
      }
      if (/^outline$/.test(d.prop) && /^(none|0)\b/.test(d.value) && !hasFocusVisible) push("outline-none", idx, `outline: ${d.value}`);
      if (/(^|-)height$/.test(d.prop) && /\b100vh\b/.test(d.value) && !/dvh|svh|lvh/.test(b.body)) push("vh-height", idx, `${d.prop}: ${d.value}`);
      if (d.prop === "-webkit-background-clip" || d.prop === "background-clip") { if (/text/.test(d.value) && /gradient/.test(b.body)) push("gradient-text", idx, `${b.selector.split(",")[0]}`); }
      if (d.prop === "font-family" && /(h1|h2|display|hero|title)/i.test(b.selector)) {
        const first = d.value.split(",")[0].replace(/["']/g, "").trim();
        if (cfg.defaultFaces.some((x) => x.toLowerCase() === first.toLowerCase())) push("default-face", idx, `${b.selector.split(",")[0]} { font-family: ${first} }`);
      }
    }
    if (!cfg.allowTrackedCaps) {
      const body = b.body;
      const upper = /text-transform\s*:\s*uppercase/.test(body);
      const ls = body.match(/letter-spacing\s*:\s*(-?\d*\.?\d+)(em|px)/);
      const tracked = ls && ((ls[2] === "em" && parseFloat(ls[1]) > 0.03) || (ls[2] === "px" && parseFloat(ls[1]) > 0.5));
      const size = body.match(/font-size\s*:\s*(\d*\.?\d+)(px|rem)/);
      const px = size ? parseFloat(size[1]) * (size[2] === "rem" ? 16 : 1) : null;
      const small = px === null || px <= 15 || /var\(--(t|fs)-(micro|nano|2xs|xs|sm|small|tiny|label|meta)/.test(body);
      if ((upper || tracked) && small && !/h1|h2|logo|wordmark|brand/i.test(b.selector)) push("tracked-caps", b.start, `${b.selector.split(",")[0]} { ${upper ? "uppercase" : ""}${tracked ? " letter-spacing " + ls[0].split(":")[1].trim() : ""} }`);
    }
  }
  if (/@keyframes/.test(css) && !hasReducedMotion) {
    const idx = css.indexOf("@keyframes");
    push("no-reduced-motion", idx, "@keyframes without a reduced-motion rule");
  }
  return f;
}

// ---------- JSX/TSX/HTML checks
function lintMarkup(file, src, cfg) {
  const f = [];
  const lines = src.split("\n");
  const push = (rule, idx, evidence) => {
    const line = lineOf(src, idx);
    if (allowed(lines, line, rule)) return;
    f.push({ rule, line, evidence: evidence.replace(/\s+/g, " ").slice(0, 120) });
  };
  const imgRe = /<img\b[^>]*>/g;
  let m;
  while ((m = imgRe.exec(src))) {
    const tag = m[0];
    if (!/\bwidth=/.test(tag) || !/\bheight=/.test(tag)) {
      if (!/aspect-?ratio|aspectRatio/.test(tag)) push("img-no-size", m.index, tag);
    }
  }
  if (!cfg.colourAllow.some((p) => file.includes(p))) {
    const styleRe = /style=\{\{([^{}]*)\}/g;
    while ((m = styleRe.exec(src))) {
      for (const c of m[1].match(colourRe) || []) push("inline-colour", m.index, `style={{ … ${c} … }}`);
    }
  }
  return f;
}

function lintBanned(file, src, cfg) {
  const f = [];
  const lines = src.split("\n");
  for (const b of cfg.banned || []) {
    if (!b || !b.id || !b.pattern) continue;
    if (b.files && !new RegExp(b.files).test(file)) continue;
    const rule = `banned:${b.id}`;
    RULES[rule] = { tier: b.tier || "reflex", says: b.says || `matches the banned pattern ${b.pattern}`, fix: b.fix || "see docs/design/DESIGN.md" };
    let re;
    try { re = new RegExp(b.pattern, "g"); } catch { continue; }
    let m;
    while ((m = re.exec(src))) {
      const line = lineOf(src, m.index);
      if (!allowed(lines, line, rule)) f.push({ rule, line, evidence: m[0].replace(/\s+/g, " ").slice(0, 120) });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  }
  return f;
}

export function lintSource(file, src, cfg = DEFAULTS) {
  const own = isCss(file) ? lintCss(file, src, cfg) : isMarkup(file) ? lintMarkup(file, src, cfg) : [];
  return own.concat(lintBanned(file, src, cfg));
}

// ---------- config, files, git
export function loadConfig(root) {
  const p = join(root, ".taste.json");
  if (!existsSync(p)) return { ...DEFAULTS };
  try { return { ...DEFAULTS, ...JSON.parse(readFileSync(p, "utf8")) }; } catch { return { ...DEFAULTS }; }
}

function gitRoot(start) {
  try { return execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: start, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return resolve(start); }
}

export function atRevision(root, rev, file) {
  try { return execFileSync("git", ["show", `${rev}:${relative(root, file)}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 32 << 20 }); } catch { return ""; }
}

function expand(args) {
  const out = [];
  const walk = (dir) => {
    for (const n of readdirSync(dir)) {
      if (n === "node_modules" || n.startsWith(".") || n === "dist" || n === "build") continue;
      const p = join(dir, n);
      const s = statSync(p);
      if (s.isDirectory()) walk(p); else if (isCss(p) || isMarkup(p)) out.push(p);
    }
  };
  for (const a of args) {
    if (existsSync(a) && statSync(a).isDirectory()) walk(a);
    else if (existsSync(a)) out.push(a);
    else if (a.includes("*")) {
      const dir = dirname(a.split("*")[0] + "x"), ext = extname(a);
      if (existsSync(dir)) for (const n of readdirSync(dir)) if (!ext || n.endsWith(ext)) out.push(join(dir, n));
    }
  }
  return [...new Set(out.map((p) => resolve(p)))];
}

const count = (findings) => findings.reduce((acc, x) => ((acc[x.rule] = (acc[x.rule] || 0) + 1), acc), {});

// Ratchet: report rules whose count went up versus a git revision, with the new lines.
export function ratchet(file, src, oldSrc, cfg) {
  const now = lintSource(file, src, cfg);
  const before = oldSrc ? lintSource(file, oldSrc, cfg) : [];
  const a = count(before), b = count(now);
  const worse = Object.keys(b).filter((r) => (b[r] || 0) > (a[r] || 0));
  const oldEvidence = new Set(before.map((x) => x.rule + "|" + x.evidence));
  return worse.flatMap((r) => {
    const fresh = now.filter((x) => x.rule === r && !oldEvidence.has(x.rule + "|" + x.evidence));
    return (fresh.length ? fresh : now.filter((x) => x.rule === r)).slice(0, b[r] - (a[r] || 0));
  });
}

function main() {
  const argv = process.argv.slice(2);
  const json = argv.includes("--json");
  const ri = argv.indexOf("--ratchet");
  const rev = ri >= 0 ? argv[ri + 1] : null;
  const files = expand(argv.filter((a, i) => !a.startsWith("--") && !(ri >= 0 && i === ri + 1)));
  if (!files.length) { console.error("usage: taste-lint [--ratchet REV] [--json] <files|dirs|globs>"); process.exit(2); }
  const root = gitRoot(dirname(files[0]));
  const cfg = loadConfig(root);
  const report = [];
  for (const file of files) {
    const src = readFileSync(file, "utf8");
    const findings = rev ? ratchet(file, src, atRevision(root, rev, file), cfg) : lintSource(file, src, cfg);
    for (const x of findings) report.push({ file: relative(root, file), ...x, tier: RULES[x.rule].tier, says: RULES[x.rule].says, fix: RULES[x.rule].fix });
  }
  if (json) { process.stdout.write(JSON.stringify({ findings: report }, null, 1)); return; }
  const byRule = count(report);
  const floor = report.filter((x) => x.tier === "floor").length;
  console.log(`taste-lint: ${report.length} finding${report.length === 1 ? "" : "s"} in ${files.length} file${files.length === 1 ? "" : "s"}${rev ? ` (new since ${rev})` : ""}; ${floor} floor`);
  for (const [r, n] of Object.entries(byRule).sort((x, y) => y[1] - x[1])) console.log(`  ${String(n).padStart(4)}  ${r.padEnd(18)} ${RULES[r].tier.padEnd(6)} ${RULES[r].says}`);
  if (argv.includes("--list")) for (const x of report) console.log(`${x.file}:${x.line}  ${x.rule}  ${x.evidence}`);
  process.exitCode = floor ? 1 : 0;
}

export { RULES, DEFAULTS };
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("taste-lint.mjs")) main();
