/**
 * Record real Treg responses for the demo scope into a replay fixture.
 *   TREG_TOKEN=trg_live_… pnpm tsx scripts/capture-fixtures.ts [out.json]
 * Spends real credits (a few cents). The output keeps only the fields Scout reads (no usernames or avatars), but it still
 * holds public posts and ads: review it and check provider terms before committing (docs/operations/providers-and-licensing.md).
 */
import { writeFileSync } from "node:fs";
import { TregProvider, trimForFixture, type ReplayFixture } from "@scout/research";
import { compileRules } from "@scout/compiler";
import type { CreateInvestigationOp, TaskKind } from "@scout/contracts";

const token = process.env.TREG_TOKEN;
if (!token) throw new Error("Set TREG_TOKEN.");
const out = process.argv[2] ?? "evals/fixtures/captured-sunscreen.json";
const op = compileRules("Find similar Indian sunscreen ads under ₹500 and check whether customers complain about white cast") as CreateInvestigationOp;
const p = new TregProvider({ token, baseUrl: process.env.TREG_BASE_URL });
const tasks: Partial<Record<TaskKind, unknown>> = {};
let cost = 0;
for (const kind of ["comparable_ads", "consumer_discussions", "price_check", "search_trends"] as TaskKind[]) {
  try {
    const r = await p.raw(kind, op.scope, AbortSignal.timeout(30_000));
    tasks[kind] = trimForFixture(kind, r.body); // only the fields Scout reads: no usernames, avatars or thumbnails
    cost += r.cost ?? 0; // undefined: Treg did not report the price
    console.log(`${kind}: ok (call ${r.callId ?? "?"}, ${r.cost} µ$)`);
  } catch (e) {
    console.log(`${kind}: FAILED ${(e as Error).message}`);
  }
}
const fixture: ReplayFixture = {
  origin: "captured",
  capturedAt: new Date().toISOString(),
  note: `Captured from live Treg calls for scope "${op.scope.objective}". Total cost ${cost} micro-USD.`,
  tasks,
};
writeFileSync(out, JSON.stringify(fixture, null, 2));
console.log(`→ ${out}. Run the API with SCOUT_REPLAY_FIXTURE=${out}`);
