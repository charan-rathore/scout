// Rewrites the contributors table in README.md from git history: commits per author on main, merges excluded.
// Names only, never emails. Run after fetching: `git fetch origin && node scripts/contributors.mjs`.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const START = "<!-- contributors:start -->";
const END = "<!-- contributors:end -->";
/** Authors that are tools, not people, and how to describe them. */
const AGENTS = { Claude: "Claude (AI coding agent, commits it authored itself)" };

/** `git shortlog -sn` output -> [{ name, commits }], most commits first. */
export function parseShortlog(text) {
  return text
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(.+?)\s*$/.exec(line))
    .filter(Boolean)
    .map(([, n, name]) => ({ name, commits: Number(n) }))
    .sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name));
}

export function table(rows, { ref, date }) {
  const total = rows.reduce((s, r) => s + r.commits, 0);
  const lines = rows.map((r) => `| ${AGENTS[r.name] ?? r.name} | ${r.commits} | ${Math.round((r.commits / total) * 100)}% |`);
  return [
    `Commits on \`${ref}\` as of ${date}, merge commits left out (${total} in all). Live view: [GitHub contributors graph](https://github.com/charan-rathore/scout/graphs/contributors).`,
    "",
    "| Contributor | Commits | Share |",
    "|---|--:|--:|",
    ...lines,
  ].join("\n");
}

export function replaceBlock(readme, block) {
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a < 0 || b < a) throw new Error(`README.md needs ${START} and ${END}.`);
  return `${readme.slice(0, a + START.length)}\n${block}\n${readme.slice(b)}`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  const ref = process.argv[2] ?? (git("rev-parse", "--verify", "--quiet", "origin/main").trim() ? "origin/main" : "HEAD");
  const date = git("log", "-1", "--format=%cs", ref).trim();
  const rows = parseShortlog(git("shortlog", "-sn", "--no-merges", ref));
  const readme = readFileSync("README.md", "utf8");
  writeFileSync("README.md", replaceBlock(readme, table(rows, { ref: ref.replace(/^origin\//, ""), date })));
  console.log(rows.map((r) => `${r.commits}\t${r.name}`).join("\n"));
}
