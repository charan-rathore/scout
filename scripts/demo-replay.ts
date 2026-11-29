/**
 * Runs the full demo journey in-process (no server, no network) and prints
 * Benchmark D: incremental revision vs a full rerun. `pnpm demo:replay`
 * Use it to rehearse the story and to check numbers before quoting them.
 */
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, executePlan, reconcilePrices, synthesise, type ReplayFixture } from "@scout/research";
import { compileRules } from "@scout/compiler";
import type { CreateInvestigationOp, ReviseOp } from "@scout/contracts";

const fixturePath = process.argv[2] ?? new URL("../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url).pathname;
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as ReplayFixture;
const P = "demo";
const SAY1 = "Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.";
const SAY2 = "Actually, focus on products below ₹500, but keep the earlier customer research.";

const rw = new Rewind(new MemoryStore());
const provider = new ReplayProvider(fixture);
console.log(`fixture: ${fixture.origin} (${fixture.note.slice(0, 70)}…)\n`);

const op1 = compileRules(SAY1) as CreateInvestigationOp;
const c = await rw.create(P, op1);
const run1 = await executePlan({ rewind: rw, provider, projectId: P, run: await rw.startRun(c.investigation.id, 1, "replay"), scope: c.revision.scope, plan: c.revision.plan });
console.log(`rev 1  ${c.revision.plan.map((d) => `${d.kind}:${d.action}`).join("  ")}  calls=${run1.stats.externalCalls}`);

const op2 = compileRules(SAY2, { current: { revision: 1, parentRevision: null, scope: c.revision.scope } }) as ReviseOp;
const r2 = await rw.revise(P, c.investigation.id, op2);
const run2 = await executePlan({ rewind: rw, provider, projectId: P, run: await rw.startRun(c.investigation.id, 2, "replay"), scope: r2.revision.scope, plan: r2.revision.plan });
console.log(`rev 2  ${r2.revision.plan.map((d) => `${d.kind}:${d.action}`).join("  ")}  calls=${run2.stats.externalCalls}`);
console.log(`       ${r2.revision.summary.join(" ")}`);

// Baseline: the same revised scope investigated from scratch.
const fresh = new Rewind(new MemoryStore());
const f = await fresh.create(P, { operation: "create_investigation", scope: r2.revision.scope, requestedTasks: r2.revision.plan.map((d) => d.kind) });
const runF = await executePlan({ rewind: fresh, provider: new ReplayProvider(fixture), projectId: P, run: await fresh.startRun(f.investigation.id, 1, "replay"), scope: f.revision.scope, plan: f.revision.plan });

const r3 = await rw.restore(P, c.investigation.id, { operation: "restore_revision", baseRevision: 2, targetRevision: 1 });
const restoreCalls = r3.revision.plan.filter((d) => d.action === "run").length;

const view = await rw.view(P, c.investigation.id, 2);
const ev = reconcilePrices(view.evidence, view.revision.scope);
const count = (a: string) => ev.filter((e) => e.applicability === a).length;
console.log(`\nBenchmark D (replay, ${fixture.origin} fixture)`);
console.log(`  revision via Rewind     ${run2.stats.externalCalls} provider calls`);
console.log(`  same scope from scratch ${runF.stats.externalCalls} provider calls`);
console.log(`  restore revision 1      ${restoreCalls} provider calls`);
console.log(`  evidence in rev 2       active=${count("active")} reused=${count("reused")} excluded=${count("excluded")} needs_check=${count("needs_check")}`);
console.log(`\nInsights:`);
for (const i of synthesise(ev, view.revision.scope)) console.log(`  [${i.claimType}] ${i.text}`);
