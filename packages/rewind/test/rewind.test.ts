import { describe, expect, it, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import type { CreateInvestigationOp, Evidence, TaskKind } from "@scout/contracts";
import {
  MemoryStore,
  Rewind,
  SqlStore,
  applyPatch,
  changedFields,
  checkApplicability,
  coreMigrationSql,
  pgliteClient,
  planTasks,
  taskCacheKey,
  type RewindStore,
} from "@scout/rewind";

const P = "proj_demo";
const createOp: CreateInvestigationOp = {
  operation: "create_investigation",
  scope: {
    objective: "Find similar Indian sunscreen ads and check whether customers complain about white cast",
    market: "IN",
    category: "sunscreen",
    topics: ["white cast"],
    brandOrigin: "any",
    currency: "INR",
    exclude: [],
  },
  requestedTasks: ["comparable_ads", "consumer_discussions"],
};

let seq = 0;
const ev = (kind: TaskKind, title: string, attrs: Evidence["attributes"] = {}): Evidence => ({
  id: `ev_${title.replace(/\W/g, "").slice(0, 12)}${seq++}`,
  taskKind: kind,
  claimType: kind === "consumer_discussions" ? "anecdote" : "observation",
  title,
  snippet: "",
  url: `https://example.org/${encodeURIComponent(title)}`,
  attributes: attrs,
  provenance: { provider: "test", endpoint: "t", retrievedAt: "2026-11-29T00:00:00Z", mode: "replay" },
  contentHash: `h_${title}`,
});

async function completeRun(rw: Rewind, invId: string, rev: number, results: Partial<Record<TaskKind, Evidence[]>>) {
  const view = await rw.view(P, invId, rev);
  const run = await rw.startRun(invId, rev, "replay");
  for (const d of view.revision.plan.filter((x) => x.action === "run")) {
    await rw.publishTaskResult(P, run.id, { kind: d.kind, cacheKey: d.cacheKey, ok: true, evidence: results[d.kind] ?? [] });
  }
  await rw.finishRun(run.id, "completed", { externalCalls: 0, cacheHits: 0, reusedEvidence: 0, costMicroUsd: 0, failures: 0, durationMs: 0 });
  return run;
}

describe("scope + planning (pure)", () => {
  it("cache key ignores fields a task doesn't read", () => {
    const a = createOp.scope as never;
    const b = applyPatch(a, { priceMax: 500 });
    expect(taskCacheKey("consumer_discussions", a)).toBe(taskCacheKey("consumer_discussions", b));
    expect(taskCacheKey("comparable_ads", a)).not.toBe(taskCacheKey("comparable_ads", b));
  });

  it("normalises case and order so equal scopes hash equally", () => {
    const a = applyPatch(createOp.scope as never, { topics: ["White Cast", "sticky feel"] });
    const b = applyPatch(createOp.scope as never, { topics: ["sticky feel", "white cast"] });
    expect(changedFields(a, b)).toEqual([]);
  });

  it("null in a patch removes a constraint", () => {
    const capped = applyPatch(createOp.scope as never, { priceMax: 500 });
    expect(applyPatch(capped, { priceMax: null }).priceMax).toBeUndefined();
  });

  it("plans reuse for unaffected tasks and runs affected ones", () => {
    const prev = applyPatch(createOp.scope as never, {});
    const next = applyPatch(prev, { priceMax: 500 });
    const completed = new Map([
      [taskCacheKey("comparable_ads", prev), 1],
      [taskCacheKey("consumer_discussions", prev), 1],
    ]);
    const plan = planTasks({
      previous: prev,
      next,
      existingTasks: ["comparable_ads", "consumer_discussions"],
      requested: ["price_check"],
      preserve: ["consumer_discussions"],
      completed,
      previousSources: new Map([["consumer_discussions", { cacheKey: taskCacheKey("consumer_discussions", prev), revision: 1 }]]),
    });
    expect(plan.map((d) => [d.kind, d.action])).toEqual([
      ["comparable_ads", "run"],
      ["consumer_discussions", "reuse"],
      ["price_check", "run"],
    ]);
    expect(plan[0]!.changedDependencies).toEqual(["priceMax"]);
  });
});

describe("applicability", () => {
  const scope = applyPatch(createOp.scope as never, { priceMax: 500, brandOrigin: "indian", exclude: ["Lakmé"] });
  it("excludes over-cap, flags unknown price, never price-checks customer posts", () => {
    expect(checkApplicability(ev("comparable_ads", "A", { priceInr: 649, brandOrigin: "indian" }), scope).applicability).toBe("excluded");
    expect(checkApplicability(ev("comparable_ads", "B", { brandOrigin: "indian" }), scope).applicability).toBe("needs_check");
    expect(checkApplicability(ev("consumer_discussions", "C"), scope).applicability).toBe("active");
  });
  it("respects negation and foreign brands", () => {
    expect(checkApplicability(ev("comparable_ads", "Lakmé sun expert", { priceInr: 300, brandOrigin: "indian" }), scope).applicability).toBe("excluded");
    expect(checkApplicability(ev("comparable_ads", "X", { priceInr: 300, brandOrigin: "international" }), scope).applicability).toBe("excluded");
  });
});

const stores: Array<[string, () => Promise<RewindStore>]> = [
  ["MemoryStore", async () => new MemoryStore()],
  [
    "SqlStore (PGlite)",
    async () => {
      const db = new PGlite();
      await db.exec(coreMigrationSql());
      return new SqlStore(pgliteClient(db as never));
    },
  ],
];

describe.each(stores)("Rewind invariants on %s", (_name, make) => {
  let rw: Rewind;
  beforeEach(async () => {
    rw = new Rewind(await make());
  });

  it("revision 2 reuses customer research and refreshes price-dependent ads", async () => {
    const c = await rw.create(P, createOp, { idempotencyKey: "create-key-1" });
    const dear = ev("comparable_ads", "Dear ad", { priceInr: 649, brandOrigin: "indian" });
    const cheap = ev("comparable_ads", "Cheap ad", { priceInr: 349, brandOrigin: "indian" });
    const post = ev("consumer_discussions", "White cast everywhere");
    await completeRun(rw, c.investigation.id, 1, { comparable_ads: [dear, cheap], consumer_discussions: [post] });

    const r2 = await rw.revise(P, c.investigation.id, {
      operation: "revise_investigation",
      baseRevision: 1,
      scopePatch: { priceMax: 500 },
      preserve: ["consumer_discussions"],
      requestedTasks: [],
    }, "revise-key-1");
    expect(r2.revision.number).toBe(2);
    expect(r2.revision.plan.find((d) => d.kind === "consumer_discussions")!.action).toBe("reuse");
    expect(r2.revision.summary.join(" ")).toMatch(/Price capped at ₹500.*Customer research retained/);
    const r3 = await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 2, scopePatch: {}, preserve: [], requestedTasks: ["price_check"] });
    expect(r3.revision.summary).toContain("Price checks added.");

    const v = await rw.view(P, c.investigation.id, 2);
    const by = Object.fromEntries(v.evidence.map((e) => [e.title, e.applicability]));
    expect(by["White cast everywhere"]).toBe("reused");
    expect(by["Dear ad"]).toBe("excluded");
    expect(by["Cheap ad"]).toBe("reused");

    // revision 1 is untouched
    const v1 = await rw.view(P, c.investigation.id, 1);
    expect(v1.revision.scope.priceMax).toBeUndefined();
    expect(v1.evidence.find((e) => e.title === "Dear ad")!.applicability).toBe("active");
  });

  it("duplicate submissions do not create duplicate revisions", async () => {
    const a = await rw.create(P, createOp, { idempotencyKey: "same-create" });
    const b = await rw.create(P, createOp, { idempotencyKey: "same-create" });
    expect(b.replayed).toBe(true);
    expect(b.investigation.id).toBe(a.investigation.id);
    const op = { operation: "revise_investigation" as const, baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] };
    const r1 = await rw.revise(P, a.investigation.id, op, "same-revise");
    const r2 = await rw.revise(P, a.investigation.id, op, "same-revise");
    expect(r2.replayed).toBe(true);
    expect(r2.revision.number).toBe(r1.revision.number);
    expect((await rw.view(P, a.investigation.id)).revisions).toHaveLength(2);
  });

  it("concurrent edits on the same base: exactly one wins, the other gets a conflict", async () => {
    const c = await rw.create(P, createOp);
    const mk = (n: number) => ({ operation: "revise_investigation" as const, baseRevision: 1, scopePatch: { priceMax: n }, preserve: [], requestedTasks: [] });
    const results = await Promise.allSettled([rw.revise(P, c.investigation.id, mk(400), "k-aaaaaaaa"), rw.revise(P, c.investigation.id, mk(600), "k-bbbbbbbb")]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.code).toBe("revision_conflict");
  });

  it("restore creates a new revision and needs no new research", async () => {
    const c = await rw.create(P, createOp);
    await completeRun(rw, c.investigation.id, 1, { comparable_ads: [ev("comparable_ads", "Ad", { priceInr: 649 })], consumer_discussions: [ev("consumer_discussions", "Post")] });
    await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] });
    const r3 = await rw.restore(P, c.investigation.id, { operation: "restore_revision", baseRevision: 2, targetRevision: 1 });
    expect(r3.revision.number).toBe(3);
    expect(r3.revision.parentNumber).toBe(2);
    expect(r3.revision.plan.every((d) => d.action === "reuse")).toBe(true);
    expect(r3.revision.summary[0]).toBe("Restored revision 1.");
    const v = await rw.view(P, c.investigation.id, 3);
    expect(v.evidence.find((e) => e.title === "Ad")!.applicability).toBe("reused");
  });

  it("cancelled runs cannot publish, and their keys are not treated as completed", async () => {
    const c = await rw.create(P, createOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    await rw.cancelRun(run.id);
    const d = c.revision.plan[0]!;
    await expect(rw.publishTaskResult(P, run.id, { kind: d.kind, cacheKey: d.cacheKey, ok: true, evidence: [ev(d.kind, "Late")] })).rejects.toMatchObject({ code: "run_closed" });
    const r2 = await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { topics: ["white cast", "sticky feel"] }, preserve: [], requestedTasks: [] });
    expect(r2.revision.plan.every((x) => x.action === "run")).toBe(true);
  });

  it("a delayed result for an old revision never changes the newer revision's scope", async () => {
    const c = await rw.create(P, createOp);
    const slow = await rw.startRun(c.investigation.id, 1, "replay");
    await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] });
    const ads = c.revision.plan.find((d) => d.kind === "comparable_ads")!;
    await rw.publishTaskResult(P, slow.id, { kind: "comparable_ads", cacheKey: ads.cacheKey, ok: true, evidence: [ev("comparable_ads", "Late dear", { priceInr: 900 })] });
    const v2 = await rw.view(P, c.investigation.id, 2);
    expect(v2.revision.scope.priceMax).toBe(500);
    // it may be carried forward, but only after being re-checked against revision 2's scope
    expect(v2.evidence.find((e) => e.title === "Late dear")?.applicability ?? "excluded").toBe("excluded");
  });

  it("commits at most one terminal state when cancel and finish race", async () => {
    const created = await rw.create(P, createOp);
    const run = await rw.startRun(created.investigation.id, 1, "replay");
    const [cancelled, finished] = await Promise.all([
      rw.cancelRun(run.id),
      rw.finishRun(run.id, "completed", run.stats),
    ]);
    expect(cancelled.status).toBe(finished.status);
    expect((await rw.getRun(run.id))?.status).toBe(cancelled.status);
  });

  it("never adds evidence from a later rerun to an older revision with the same key", async () => {
    const { investigation } = await rw.create(P, createOp);
    const id = investigation.id;
    await completeRun(rw, id, 1, { comparable_ads: [ev("comparable_ads", "Original ad")] });
    await rw.revise(P, id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { topics: ["sticky feel"] }, preserve: [], requestedTasks: [] });
    await rw.revise(P, id, { operation: "revise_investigation", baseRevision: 2, scopePatch: { topics: createOp.scope.topics }, preserve: [], requestedTasks: ["comparable_ads"] });
    await completeRun(rw, id, 3, { comparable_ads: [ev("comparable_ads", "Refreshed ad")] });

    expect((await rw.view(P, id, 1)).evidence.map((row) => row.title)).toEqual(["Original ad"]);
    expect((await rw.view(P, id, 3)).evidence.map((row) => row.title)).toContain("Refreshed ad");
  });

  it("preserves the refreshed source when a later scope matches that source again", async () => {
    const kind = "consumer_discussions" as const;
    const { investigation } = await rw.create(P, { ...createOp, requestedTasks: [kind] });
    const id = investigation.id;
    await completeRun(rw, id, 1, { [kind]: [ev(kind, "First result")] });
    const revise = (baseRevision: number, topics: string[], preserve: boolean) => rw.revise(P, id, {
      operation: "revise_investigation", baseRevision, scopePatch: { topics },
      preserve: preserve ? [kind] : [], requestedTasks: preserve ? [] : [kind],
    });
    const alternative = ["sticky feel"];
    await revise(1, alternative, false);
    await revise(2, createOp.scope.topics, false);
    await completeRun(rw, id, 3, { [kind]: [ev(kind, "Refreshed result")] });
    await revise(3, alternative, true);
    const fifth = await revise(4, createOp.scope.topics, true);

    expect(fifth.revision.plan[0]).toMatchObject({ action: "reuse", reusedFromRevision: 3 });
    expect((await rw.view(P, id, 5)).evidence.map(({ title }) => title)).toEqual(["Refreshed result"]);
  });

  it("totals count runs and evidence without exposing content", async () => {
    const c = await rw.create(P, createOp);
    await completeRun(rw, c.investigation.id, 1, { comparable_ads: [ev("comparable_ads", "T ad", { priceInr: 300 })], consumer_discussions: [ev("consumer_discussions", "T post")] });
    const t = await rw.totals();
    expect(t).toMatchObject({ investigations: 1, revisions: 1, runs: 1 });
    expect(t.evidence).toEqual({ comparable_ads: 1, consumer_discussions: 1 });
  });

  it("preserves both projects' receipts for an identical provider observation", async () => {
    const first = await rw.create(P, createOp);
    const secondProject = "another_project";
    const second = await rw.create(secondProject, createOp);
    const row = ev("comparable_ads", "Shared public ad");
    for (const [projectId, commit] of [[P, first], [secondProject, second]] as const) {
      const run = await rw.startRun(commit.investigation.id, 1, "replay");
      const task = commit.revision.plan.find((task) => task.kind === "comparable_ads")!;
      await rw.publishTaskResult(projectId, run.id, { kind: task.kind, cacheKey: task.cacheKey, ok: true, evidence: [row] });
    }
    for (const [projectId, commit] of [[P, first], [secondProject, second]] as const) {
      expect((await rw.view(projectId, commit.investigation.id)).evidence.map(({ title }) => title)).toEqual([row.title]);
    }
  });

  it("tenants are isolated", async () => {
    const c = await rw.create(P, createOp);
    await expect(rw.view("someone_else", c.investigation.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("another project cannot cancel a run it does not own, and the owner still can", async () => {
    const c = await rw.create(P, createOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    await expect(rw.cancelRunFor("someone_else", run.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await rw.getRun(run.id))!.status).toBe("running");
    expect((await rw.cancelRunFor(P, run.id)).status).toBe("cancelled");
  });

  it("closes a run left open by a killed function, and only that run", async () => {
    const c = await rw.create(P, createOp);
    const finished = await completeRun(rw, c.investigation.id, 1, {});
    const orphan = await rw.startRun(c.investigation.id, 1, "replay");
    expect(await rw.closeStaleRuns(c.investigation.id, 60_000)).toEqual([]); // too young
    const closed = await rw.closeStaleRuns(c.investigation.id, 60_000, Date.now() + 120_000);
    expect(closed.map((r) => r.id)).toEqual([orphan.id]);
    expect(closed[0]!.status).toBe("failed");
    expect(closed[0]!.errors[0]!.message).toMatch(/interrupted/);
    expect((await rw.getRun(finished.id))!.status).toBe("completed");
    expect(await rw.closeStaleRuns(c.investigation.id, 60_000, Date.now() + 120_000)).toEqual([]); // idempotent
  });
});


it("reruns a preserved task that never completed", () => {
  const scope = applyPatch(createOp.scope, {});
  const kind = "consumer_discussions" as const;
  const key = taskCacheKey(kind, scope);
  const [decision] = planTasks({ previous: scope, next: scope, existingTasks: [kind], requested: [], preserve: [kind], completed: new Map([[key, 1]]), previousSources: new Map() });
  expect(decision?.action).toBe("run");
});
it("keeps the actual earlier source across repeated preservation", () => {
  const original = applyPatch(createOp.scope, {});
  const current = applyPatch(original, { topics: ["sticky feel"] });
  const kind = "consumer_discussions" as const;
  const key = taskCacheKey(kind, original);
  const [decision] = planTasks({ previous: current, next: current, existingTasks: [kind], requested: [], preserve: [kind], completed: new Map([[key, 1]]), previousSources: new Map([[kind, { cacheKey: key, revision: 3 }]]) });
  expect(decision).toMatchObject({ action: "preserve", cacheKey: key, reusedFromRevision: 3 });
});

describe.each(stores)("spoken history: the words behind each revision (VGIT-01) on %s", (_name, make) => {
  it("keeps the exact words on create, revise and restore, and leaves button restores without words", async () => {
    const rw = new Rewind(await make());
    const c = await rw.create(P, createOp, { idempotencyKey: "said-1", said: { text: "Yeh opening interesting hai. Find similar sunscreen ads", channel: "wispr" } });
    const r2 = await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] }, "said-2",
      { text: "सिर्फ़ ₹500 के अंदर वाले दिखाओ", lang: "hi-IN", channel: "phone" });
    const r3 = await rw.restore(P, c.investigation.id, { operation: "restore_revision", baseRevision: 2, targetRevision: 1 }, "said-3", { text: "pehle wala", channel: "browser" });
    const r4 = await rw.restore(P, c.investigation.id, { operation: "restore_revision", baseRevision: 3, targetRevision: 2 }, "said-4");
    const all = (await rw.view(P, c.investigation.id)).revisions;
    expect(all.map((r) => r.said?.text ?? null)).toEqual(["Yeh opening interesting hai. Find similar sunscreen ads", "सिर्फ़ ₹500 के अंदर वाले दिखाओ", "pehle wala", null]);
    expect(all[1]!.said).toEqual({ text: "सिर्फ़ ₹500 के अंदर वाले दिखाओ", lang: "hi-IN", channel: "phone" });
    expect(r3.revision.said?.channel).toBe("browser");
    expect(r4.revision.said).toBeUndefined();
    // a replayed request returns the original words, not new ones
    const again = await rw.revise(P, c.investigation.id, { operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [] }, "said-2", { text: "something else" });
    expect(again.replayed).toBe(true);
    expect(again.revision.said?.text).toBe("सिर्फ़ ₹500 के अंदर वाले दिखाओ");
  });
});

describe("SqlStore without the said column (deployment before migration 0010)", () => {
  it("still writes revisions when the role cannot add the column", async () => {
    const db = new PGlite();
    await db.exec(coreMigrationSql());
    const client = pgliteClient(db as never);
    const denying = { ...client, query: (sql: string, params?: unknown[]) => (/alter table revisions/.test(sql) ? Promise.reject(new Error("permission denied")) : client.query(sql, params as never)) } as typeof client;
    const rw = new Rewind(new SqlStore(denying));
    const c = await rw.create(P, createOp, { said: { text: "hello", channel: "keyboard" } });
    expect(c.revision.number).toBe(1);
    expect((await rw.view(P, c.investigation.id)).revision.said).toBeUndefined();
  });

  it("checks again after a transient error and stores words on subsequent revisions", async () => {
    const db = new PGlite();
    try {
      await db.exec(coreMigrationSql());
      await db.exec("alter table revisions add column said jsonb");
      const client = pgliteClient(db as never);
      let failOnce = true;
      const flaky: typeof client = {
        ...client,
        query(sql, params) {
          if (failOnce && sql.includes("information_schema.columns")) {
            failOnce = false;
            return Promise.reject(new Error("temporary connection failure"));
          }
          return client.query(sql, params);
        },
      };
      const rw = new Rewind(new SqlStore(flaky));
      const first = await rw.create(P, createOp, { said: { text: "find sunscreen ads" } });
      expect((await rw.view(P, first.investigation.id)).revision.said).toBeUndefined();

      await rw.revise(P, first.investigation.id, {
        operation: "revise_investigation", baseRevision: 1, scopePatch: { priceMax: 500 }, preserve: [], requestedTasks: [],
      }, "said-recovery", { text: "under ₹500", channel: "keyboard" });
      expect((await rw.view(P, first.investigation.id)).revision.said).toEqual({ text: "under ₹500", channel: "keyboard" });
    } finally {
      await db.close();
    }
  });
});

describe.each(stores)("weekly moves kept as revisions (MOVE-02) on %s", (_name, make) => {
  const move = (what: string) => ({
    id: `mv_${what}`, reportId: "sr_1", generatedAt: "2026-12-05T10:00:00Z", shop: "Masala & Co. Café", vertical: "cafe" as const,
    promote: { what, hook: "best filter coffee", basis: "customer_phrase" as const },
    reasons: [{ kind: "customers" as const, text: "Customers praise it.", spoken: "Log tareef karte hain.", evidence: [] }],
    format: { kind: "reel" as const, seconds: 20, cta: "Aaj aaiye", channels: ["instagram"] },
    confidence: "strong" as const, confidenceWhy: "Many reviews.", alternatives: [], spoken: "Filter coffee promote karo.",
  });

  it("replays simultaneous first requests with the same key", async () => {
    const store = await make();
    const a = new Rewind(store);
    const b = new Rewind(store);
    const request = { move: move("filter coffee"), category: "cafe", idempotencyKey: "same-first" };
    const results = await Promise.all([a.recordMove(P, request), b.recordMove(P, request)]);
    expect(results.map((result) => result.replayed).sort()).toEqual([false, true]);
    expect(new Set(results.map((result) => result.investigation.id)).size).toBe(1);
    expect(await a.list(P)).toHaveLength(1);
  });

  it("puts distinct simultaneous first requests on the same timeline", async () => {
    const store = await make();
    const a = new Rewind(store);
    const b = new Rewind(store);
    const results = await Promise.all([
      a.recordMove(P, { move: move("filter coffee"), category: "cafe", idempotencyKey: "first-coffee" }),
      b.recordMove(P, { move: move("plum cake"), category: "cafe", idempotencyKey: "first-cake" }),
    ]);
    expect(results.map((result) => result.revision.number).sort()).toEqual([1, 2]);
    expect(new Set(results.map((result) => result.investigation.id)).size).toBe(1);
    expect(await a.list(P)).toHaveLength(1);
  });

  it("keeps each move as a revision of one investigation, with the words and the move itself", async () => {
    const rw = new Rewind(await make());
    const a = await rw.recordMove(P, { move: move("filter coffee"), category: "cafe", idempotencyKey: "mv-1", said: { text: "iss hafte kya promote karu?", channel: "phone" } });
    const b = await rw.recordMove(P, { move: move("plum cake"), category: "cafe", idempotencyKey: "mv-2" });
    expect(a.investigation.id).toBe(b.investigation.id);
    expect([a.revision.number, b.revision.number, b.revision.parentNumber]).toEqual([1, 2, 1]);
    const v = await rw.view(P, a.investigation.id);
    expect(v.revisions.map((r) => r.move?.promote.what)).toEqual(["filter coffee", "plum cake"]);
    expect(v.revisions[0]!.said?.text).toBe("iss hafte kya promote karu?");
    expect(v.revisions[1]!.summary).toEqual(["This week's move: plum cake"]);
    expect(v.revision.plan).toEqual([]);
  });

  it("keeps the street report the move came from, and says when a move reused it (STREET-03)", async () => {
    const rw = new Rewind(await make());
    const report = {
      id: "sr_1", mode: "replay" as const, generatedAt: "2026-12-05T10:00:00.000Z", search: "Cafe in Indiranagar, Bengaluru",
      shop: { title: "Masala & Co. Café" }, rivals: [{ title: "Kaapi Katte Café", rank: 1 }],
      phrases: [{ phrase: "filter coffee", reviews: 3, tone: "praise" as const, example: "The filter coffee was perfect." }],
      findings: [], spoken: "", reviewsRead: 5, cost: { microUsd: 2000, calls: 4 }, notes: [],
    };
    const street = { query: "Masala & Co. Café, Indiranagar", report };
    const a = await rw.recordMove(P, { move: move("filter coffee"), category: "cafe", street });
    await rw.recordMove(P, { move: move("filter coffee"), category: "cafe", street, reusedStreet: true });
    const v = await rw.view(P, a.investigation.id);
    expect(v.revision.street).toEqual(street);
    expect((await rw.view(P, a.investigation.id, 1)).revision.street).toEqual(street);
    expect(v.revisions.map((r) => r.summary)).toEqual([
      ["This week's move: filter coffee"],
      ["This week's move: filter coffee", "Street research reused from 2026-12-05 10:00 UTC: no new provider calls"],
    ]);
    const plain = await rw.recordMove("proj_plain", { move: move("x"), category: "cafe" });
    expect((await rw.view("proj_plain", plain.investigation.id)).revision.street).toBeUndefined();
  });

  it("replays an idempotent request and keeps projects apart", async () => {
    const rw = new Rewind(await make());
    const a = await rw.recordMove(P, { move: move("filter coffee"), category: "cafe", idempotencyKey: "mv-1" });
    const again = await rw.recordMove(P, { move: move("something else"), category: "cafe", idempotencyKey: "mv-1" });
    expect(again.replayed).toBe(true);
    expect(again.revision.move?.promote.what).toBe("filter coffee");
    const other = await rw.recordMove("proj_other", { move: move("x"), category: "cafe" });
    expect(other.investigation.id).not.toBe(a.investigation.id);
    expect(other.revision.number).toBe(1);
  });
});
