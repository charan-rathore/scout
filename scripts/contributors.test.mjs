import assert from "node:assert/strict";
import { test } from "node:test";
import { parseShortlog, replaceBlock, table } from "./contributors.mjs";

test("parses shortlog, most commits first, and never prints an email", () => {
  const rows = parseShortlog("    12\tCharan Rathore\n   30\tHarsh Sinha\n    5\tClaude\n");
  assert.deepEqual(rows.map((r) => r.name), ["Harsh Sinha", "Charan Rathore", "Claude"]);
  const out = table(rows, { ref: "main", date: "2026-12-05" });
  assert.match(out, /\| Harsh Sinha \| 30 \| 64% \|/);
  assert.match(out, /Claude \(AI coding agent/);
  assert.match(out, /47 in all/);
  assert.doesNotMatch(out, /@/);
});

test("replaces only the marked block", () => {
  const readme = "before\n<!-- contributors:start -->\nold\n<!-- contributors:end -->\nafter\n";
  assert.equal(replaceBlock(readme, "new"), "before\n<!-- contributors:start -->\nnew\n<!-- contributors:end -->\nafter\n");
  assert.throws(() => replaceBlock("no markers", "new"));
});
