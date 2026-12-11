import { execFileSync } from "node:child_process";
import { basename } from "node:path/posix";
import { pathToFileURL } from "node:url";

function runLog(plan) {
  const section = /^## \d+\. Run log[ \t]*$/mi.exec(plan);
  if (!section) return [];
  const body = plan.slice(section.index + section[0].length).split(/^##[ \t]/m, 1)[0];
  return [...body.matchAll(/^[ \t]*[-*][ \t]+(\S.*)$/gm)].map((match) => match[1].trim());
}

function versionIn(contracts) {
  const version = /^export const CONTRACTS_VERSION\s*=\s*["'](\d+)\.(\d+)\.(\d+)["'];?\s*$/m.exec(contracts);
  return version?.slice(1).map(Number);
}

function increasedVersion(before, after) {
  if (!before || !after) return false;
  const index = before.findIndex((part, i) => part !== after[i]);
  return index !== -1 && after[index] > before[index];
}

/** The living plan, and where it lived before it moved into docs/. A branch based on an older main still has it at the root. */
const PLAN = "docs/plan.md";
const LEGACY_PLAN = "plan.md";
const planTouched = (changedPaths) => changedPaths.includes(PLAN) || changedPaths.includes(LEGACY_PLAN);

export function checkPrPolicy({ changedPaths, survivingPaths = changedPaths, basePlan, headPlan, baseContracts, headContracts, allowNoPlanUpdate = false }) {
  const failures = [];
  if (!allowNoPlanUpdate) {
    const previous = new Set(runLog(basePlan));
    if (!planTouched(changedPaths) || !runLog(headPlan).some((line) => !previous.has(line))) {
      failures.push(`Update the ${PLAN} run log with what changed and how it was verified.`);
    }
  }
  if (changedPaths.some((path) => path.startsWith("packages/contracts/"))
      && !increasedVersion(versionIn(baseContracts), versionIn(headContracts))) {
    failures.push("Increase CONTRACTS_VERSION when changing packages/contracts.");
  }
  for (const path of survivingPaths) {
    const name = basename(path);
    const localEnv = /^\.env(?:\.|$)/.test(name) && !/^\.env(?:\.[^.]+)*\.example$/.test(name);
    const rawSample = /^workers\/media\/samples\/.*\.(?:mp4|wav)$/i.test(path);
    if (localEnv || rawSample) failures.push(`Remove local configuration or raw sample from the Git diff: ${path}`);
  }
  return failures;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, exception] = process.argv.slice(2);
  if (!base || !/^[0-9a-f]{40}$/.test(base)) throw new Error("Pass the full PR base commit SHA.");
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
  /** Read the plan at a commit, from wherever that commit keeps it. */
  const planAt = (ref) => {
    for (const path of [PLAN, LEGACY_PLAN]) {
      try {
        return execFileSync("git", ["show", `${ref}:${path}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
      } catch {
        // Not at this path in that commit: try the next one.
      }
    }
    throw new Error(`No plan found at ${PLAN} or ${LEGACY_PLAN} in ${ref}.`);
  };
  const fork = git("merge-base", base, "HEAD").trim();
  const failures = checkPrPolicy({
    changedPaths: git("diff", "--name-only", "--no-renames", "-z", fork, "HEAD").split("\0").filter(Boolean),
    survivingPaths: git("diff", "--name-only", "--no-renames", "--diff-filter=ACMRT", "-z", fork, "HEAD")
      .split("\0").filter(Boolean),
    basePlan: planAt(fork),
    headPlan: planAt("HEAD"),
    baseContracts: git("show", `${fork}:packages/contracts/src/index.ts`),
    headContracts: git("show", "HEAD:packages/contracts/src/index.ts"),
    allowNoPlanUpdate: exception === "true",
  });
  for (const failure of failures) console.error(failure);
  if (failures.length) process.exitCode = 1;
}
