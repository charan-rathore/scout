import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const run = (program, args) => execFileSync(program, args, { stdio: "inherit" });
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
const impossibleArtifacts = tracked.filter((file) => /(?:^|\/)(?:dist|coverage|\.vercel|__pycache__)(?:\/|$)|\.(?:pyc|tsbuildinfo)$/.test(file));
if (impossibleArtifacts.length) throw new Error(`Tracked build output: ${impossibleArtifacts.join(", ")}`);
const lock = () => createHash("sha256").update(readFileSync("pnpm-lock.yaml")).digest("hex");
const lockBefore = lock();
run("pnpm", ["install", "--frozen-lockfile"]);
if (lockBefore !== lock()) throw new Error("The frozen install changed pnpm-lock.yaml");
run("pnpm", ["lint"]);
run("pnpm", ["exec", "tsc", "-p", "tsconfig.json", "--noEmit", "--noUnusedLocals", "--noUnusedParameters"]);
run("pnpm", ["--filter", "@scout/web", "exec", "tsc", "--noEmit", "--noUnusedLocals", "--noUnusedParameters"]);
run("pnpm", ["exec", "vitest", "run", "packages/contracts/test"]);
run("node", ["scripts/check-unused-web-exports.mjs"]);
// The pipeline must account for every stage on the replay sample, and must not spend in replay.
run("pnpm", ["exec", "vitest", "run", "packages/onboarding/test/stages.test.ts"]);
run("python3", ["-m", "unittest", "scripts/geo/test_build_pincode_index.py"]);

const checkedPins = JSON.parse(readFileSync("data/geo/pincode-index.json", "utf8"));
for (const [pin, record] of Object.entries(checkedPins)) {
  if (!/^\d{6}$/.test(pin) || !Number.isInteger(record.offices) || record.offices < 1 || !Array.isArray(record.districts) || !record.districts.length) {
    throw new Error(`Invalid tracked PIN index row: ${pin}`);
  }
}
if (!Object.keys(checkedPins).length) throw new Error("Tracked PIN index is empty");
console.log("PIN index shape verified; input CSV is not in this checkout, so source freshness is not established.");

const root = ".vercel/output";
const fileHashes = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? fileHashes(path) : [path + ":" + createHash("sha256").update(readFileSync(path)).digest("hex")];
}).sort();
run("node", ["scripts/vercel-build.mjs"]);
const first = JSON.stringify(fileHashes(root));
run("node", ["scripts/vercel-build.mjs"]);
const second = JSON.stringify(fileHashes(root));
if (first !== second) throw new Error("Two clean build output trees differ");
console.log("Codebase health: frozen dependencies, unused locals, contract tests, tracked-artifact policy and reproducible build passed.");
