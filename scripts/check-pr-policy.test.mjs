import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPrPolicy } from "./check-pr-policy.mjs";

const plan = "## 8. Backlog\n\n| ONB-02 | done |\n\n## 16. Run log\n\n- An existing entry.\n";
const version = (value) => `export const CONTRACTS_VERSION = "${value}";\n`;
const base = {
  changedPaths: ["docs/plan.md"],
  basePlan: plan,
  headPlan: plan + "\n- The new change passed its focused tests.\n",
  baseContracts: version("0.7.0"),
  headContracts: version("0.7.0"),
};

test("requires a meaningful run-log change when plan updates are required", () => {
  assert.deepEqual(checkPrPolicy(base), []);
  assert.equal(checkPrPolicy({ ...base, headPlan: plan.replace("done", "review") }).length, 1);
  assert.equal(checkPrPolicy({ ...base, headPlan: plan + "\n- An existing entry.\n" }).length, 1);
  assert.equal(checkPrPolicy({ ...base, changedPaths: [] }).length, 1);
  assert.deepEqual(checkPrPolicy({ ...base, changedPaths: [], allowNoPlanUpdate: true }), []);
});

test("accepts the plan at its old root path, for a branch based before it moved into docs/", () => {
  assert.deepEqual(checkPrPolicy({ ...base, changedPaths: ["plan.md"] }), []);
  assert.equal(checkPrPolicy({ ...base, changedPaths: ["plan.md"], headPlan: plan }).length, 1);
});

test("requires an actual version increase for contract changes", () => {
  const change = { ...base, changedPaths: ["docs/plan.md", "packages/contracts/src/index.ts"] };
  for (const headContracts of [version("0.7.0"), version("0.6.9"), "// No version"]) {
    assert.equal(checkPrPolicy({ ...change, headContracts }).length, 1);
  }
  assert.deepEqual(checkPrPolicy({ ...change, headContracts: version("0.8.0") }), []);
});

test("rejects local configuration and raw samples even with the plan exception", () => {
  const failures = checkPrPolicy({
    ...base, allowNoPlanUpdate: true,
    changedPaths: [".env", "apps/api/.env.local", "workers/media/samples/device.wav", ".env.example", "apps/api/.env.dev.example"],
  });
  assert.equal(failures.length, 3);
  assert.deepEqual(checkPrPolicy({ ...base, changedPaths: ["docs/plan.md", ".env"], survivingPaths: ["docs/plan.md"] }), []);
});
