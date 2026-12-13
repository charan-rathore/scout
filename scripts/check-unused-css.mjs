// Fails when a stylesheet in apps/web/src/styles styles a class that no web source, browser check or eval mentions.
// Dead rules pile up as screens are rewritten; this keeps them from coming back.
//
//   node scripts/check-unused-css.mjs
//
// A class counts as used when its exact name appears in apps/web (src, test, lab, index.html), scripts or evals, or when web
// code builds it from a prefix (`tone-${x}`, "tone-" + x). Classes inside :not(), :is(), :where() and :has() are not judged,
// and leaflet-* classes belong to the map library's own DOM.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("../", import.meta.url).pathname;
const SOURCE = /\.(?:tsx?|mjs|js|html|py)$/;
const walk = (path) => {
  const full = join(root, path);
  if (statSync(full, { throwIfNoEntry: false })?.isFile()) return [path];
  return readdirSync(full, { withFileTypes: true }).flatMap((entry) =>
    entry.name === "node_modules" ? [] : entry.isDirectory() ? walk(join(path, entry.name)) : SOURCE.test(entry.name) ? [join(path, entry.name)] : []);
};
const read = (path) => readFileSync(join(root, path), "utf8");

const webSources = walk("apps/web/src").map(read).join("\n");
const corpus = [webSources, ...["apps/web/test", "apps/web/lab", "apps/web/index.html", "scripts", "evals"].flatMap(walk).map(read)].join("\n");
const words = new Set(corpus.match(/[A-Za-z0-9_-]+/g));
const prefixes = new Set([
  ...[...webSources.matchAll(/([A-Za-z0-9_-]+-)\$\{/g)].map((m) => m[1]),
  ...[...webSources.matchAll(/["'`]([A-Za-z0-9_-]+-)["'`]\s*\+/g)].map((m) => m[1]),
]);
const used = (name) => words.has(name) || name.startsWith("leaflet-") || [...prefixes].some((p) => name.startsWith(p));

/** Class names a rule's selector depends on, outside pseudo-class argument lists and attribute values. */
const classesIn = (selector) => selector
  .replace(/\[[^\]]*\]/g, "")
  .replace(/:(?:not|is|where|has)\([^)]*\)/g, "")
  .match(/\.-?[A-Za-z_][A-Za-z0-9_-]*/g)?.map((c) => c.slice(1)) ?? [];

const findings = [];
const styles = join(root, "apps/web/src/styles");
for (const file of readdirSync(styles).filter((f) => f.endsWith(".css")).sort()) {
  const css = readFileSync(join(styles, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\([^)]*\)/g, "");
  const dead = new Set();
  for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
    if (selector.trim().startsWith("@")) continue;
    for (const name of classesIn(selector)) if (!used(name)) dead.add(name);
  }
  if (dead.size) findings.push(`apps/web/src/styles/${file}: ${[...dead].sort().join(", ")}`);
}
if (findings.length) {
  console.error(`Stylesheets style classes nothing uses. Delete the rules, or use the class:\n${findings.join("\n")}`);
  process.exit(1);
}
console.log("Unused CSS classes: none");
