import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { applyPatch, MemoryStore, planTasks, Rewind, taskCacheKey } from "@scout/rewind";
import {
  MemoryResponseCache,
  ProviderError,
  ReplayProvider,
  TregProvider,
  executePlan,
  normaliseAds,
  normaliseDiscussions,
  parseInr,
  reconcilePrices,
  researchFindings,
  synthesise,
  tregRequest,
  type ReplayFixture,
  type ResearchProvider,
} from "@scout/research";
import { compileRules } from "@scout/compiler";
import { Scope, type CreateInvestigationOp, type EvidenceView, type ReviseOp, type ScoutEvent } from "@scout/contracts";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const P = "proj_demo";
const DEMO_1 = "Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast.";
const DEMO_2 = "Actually, focus on products below ₹500, but keep the earlier customer research.";

it("only reuses marketplace evidence when the canonical query inputs match", () => {
  const { scope } = compileRules(DEMO_1) as CreateInvestigationOp;
  const previous = applyPatch(scope, { topics: ["White Cast"] });
  const equivalent = applyPatch(scope, { topics: [" white cast "] });
  const changed = applyPatch(scope, { topics: ["sticky feel"] });
  const key = taskCacheKey("price_check", previous);

  expect(tregRequest("price_check", equivalent)).toEqual(tregRequest("price_check", previous));
  expect(taskCacheKey("price_check", equivalent)).toBe(key);
  expect(tregRequest("price_check", changed)).not.toEqual(tregRequest("price_check", previous));
  expect(planTasks({
    previous,
    next: changed,
    existingTasks: ["price_check"],
    requested: [],
    preserve: [],
    completed: new Map([[key, 1]]),
    previousSources: new Map([["price_check", { cacheKey: key, revision: 1 }]]),
  })).toEqual([expect.objectContaining({
    kind: "price_check",
    action: "run",
    changedDependencies: ["topics"],
    cacheKey: expect.not.stringMatching(key),
  })]);
});

describe("normalisers", () => {
  it("parses INR and rejects other currencies", () => {
    expect(parseInr("₹1,150")).toBe(1150);
    expect(parseInr("Rs. 349.00")).toBe(349);
    expect(parseInr("$9.99")).toBeUndefined();
  });
  it("drops rows with no verifiable URL", () => {
    const ctx = { provider: "t", endpoint: "e", mode: "replay" as const, retrievedAt: "2026-01-01T00:00:00Z" };
    expect(normaliseAds({ ads: [{ pageName: "X", text: "y" }] }, ctx, [])).toHaveLength(0);
    expect(normaliseDiscussions({ posts: [{ title: "t", subreddit: "s", permalink: "/r/s/1" }] }, ctx, [])[0]!.url).toBe("https://www.reddit.com/r/s/1");
  });
  it("never invents a reddit.com URL for a non-Reddit permalink (fixtures stay visibly fake)", () => {
    const ctx = { provider: "t", endpoint: "e", mode: "replay" as const, retrievedAt: "2026-01-01T00:00:00Z" };
    const [e] = normaliseDiscussions({ posts: [{ title: "t", subreddit: "s", permalink: "/synthetic/1", url: "https://fixtures.scout.invalid/posts/1" }] }, ctx, []);
    expect(e!.url).toBe("https://fixtures.scout.invalid/posts/1");
    const synthetic = fixture.tasks.consumer_discussions;
    for (const ev of normaliseDiscussions(synthetic, ctx, [])) expect(ev.url).not.toContain("reddit.com");
  });
});

describe("Treg adapter (contract, mocked HTTP)", () => {
  it("calls /call/<endpoint>, sends the token, reads cost and call id", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ posts: [{ title: "White cast", subreddit: "x", permalink: "/r/x/1" }] }), {
        headers: { "x-treg-cost-micro": "1800", "x-treg-call-id": "call_1" },
      });
    }) as unknown as typeof fetch;
    const p = new TregProvider({ token: "trg_test", fetchImpl });
    const scope = (compileRules(DEMO_1) as CreateInvestigationOp).scope;
    const r = await p.run("consumer_discussions", scope, new AbortController().signal);
    expect(seen[0]!.url).toMatch(/^https:\/\/treg\.to\/call\/scrapecreators\.reddit\.search\.posts\?query=sunscreen/);
    expect((seen[0]!.init.headers as Record<string, string>)["X-Treg-Token"]).toBe("trg_test");
    expect(r.costMicroUsd).toBe(1800);
    expect(r.evidence[0]!.provenance).toMatchObject({ provider: "treg", callId: "call_1", mode: "live" });
  });
  it("marks 429/5xx retryable and 4xx not", async () => {
    const mk = (status: number) => new TregProvider({ token: "t", fetchImpl: (async () => new Response("no", { status })) as never });
    const scope = (compileRules(DEMO_1) as CreateInvestigationOp).scope;
    await expect(mk(429).run("comparable_ads", scope, new AbortController().signal)).rejects.toMatchObject({ retryable: true });
    await expect(mk(401).run("comparable_ads", scope, new AbortController().signal)).rejects.toMatchObject({ retryable: false });
  });
});

describe("Benchmark D: incremental research on the demo journey", () => {
  it("revision 2 makes fewer external calls than a full rerun and keeps customer research", async () => {
    const rw = new Rewind(new MemoryStore());
    const provider = new ReplayProvider(fixture);
    const op1 = compileRules(DEMO_1) as CreateInvestigationOp;
    const c = await rw.create(P, op1);
    const run1 = await rw.startRun(c.investigation.id, 1, "replay");
    const events: ScoutEvent[] = [];
    const done1 = await executePlan({ rewind: rw, provider, projectId: P, run: run1, scope: c.revision.scope, plan: c.revision.plan, emit: (e) => events.push(e) });
    expect(done1.status).toBe("completed");
    expect(done1.stats.externalCalls).toBe(2);
    expect(events.map((e) => e.sequence)).toEqual([...events.keys()]);

    const op2 = compileRules(DEMO_2, { current: { revision: 1, parentRevision: null, scope: c.revision.scope } }) as ReviseOp;
    const r2 = await rw.revise(P, c.investigation.id, op2);
    const run2 = await rw.startRun(c.investigation.id, 2, "replay");
    const done2 = await executePlan({ rewind: rw, provider, projectId: P, run: run2, scope: r2.revision.scope, plan: r2.revision.plan });
    // ads refresh + price check run; customer research reused
    expect(done2.stats.externalCalls).toBe(2);
    const fullRerunCalls = r2.revision.plan.length; // 3 tasks if nothing were reused
    expect(done2.stats.externalCalls).toBeLessThan(fullRerunCalls);

    const view = await rw.view(P, c.investigation.id, 2);
    const ev = reconcilePrices(view.evidence, view.revision.scope);
    const ads = Object.fromEntries(ev.filter((e) => e.taskKind === "comparable_ads").map((e) => [e.attributes.brand, e.applicability]));
    expect(ads["Sunveil"]).toBe("excluded"); // ₹549
    expect(ads["Kesari Skin"]).toBe("active"); // ₹349
    expect(ads["Lumière Derm"]).toBe("excluded");
    expect(ev.filter((e) => e.taskKind === "consumer_discussions").every((e) => e.applicability === "reused")).toBe(true);
    expect(ev.every((e) => e.provenance.mode === "replay")).toBe(true);

    const insights = synthesise(ev, view.revision.scope);
    expect(insights.some((i) => i.claimType === "inferred_pattern" && /customer posts mention "white cast"/.test(i.text))).toBe(true);
    for (const i of insights) expect(i.basis.length).toBeGreaterThan(0);
  });
});

describe("claim receipts", () => {
  it("includes denominator evidence and the listings used to reconcile prices", async () => {
    const provider = new ReplayProvider(fixture);
    const rewind = new Rewind(new MemoryStore());
    const start = compileRules(DEMO_1) as CreateInvestigationOp;
    const { investigation, revision } = await rewind.create(P, {
      ...start,
      scope: { ...start.scope, priceMax: 500 },
      requestedTasks: ["comparable_ads", "consumer_discussions", "price_check"],
    });
    const run = await rewind.startRun(investigation.id, 1, "replay");
    await executePlan({ rewind, provider, projectId: P, run, scope: revision.scope, plan: revision.plan });
    const view = await rewind.view(P, investigation.id);
    const { evidence, insights } = researchFindings(view.evidence, revision.scope);
    const inScope = evidence.filter((row) => ["active", "reused", "preserved"].includes(row.applicability));
    const posts = inScope.filter((row) => row.taskKind === "consumer_discussions");
    const ads = inScope.filter((row) => row.taskKind === "comparable_ads");
    const count = insights.find((i) => i.text.includes('customer posts mention "white cast"'));
    expect(count?.basis).toEqual(posts.map((row) => row.id));
    expect(insights.find((i) => i.text.includes("ads address"))?.basis).toEqual(ads.map((row) => row.id));

    const kesariListing = inScope.find((row) => row.taskKind === "price_check" && row.attributes.brand === "Kesari Skin");
    expect(kesariListing).toBeDefined();
    const priced = insights.find((i) => i.text.includes("verified price"));
    expect(priced?.basis).toContain(kesariListing?.id);
    expect(priced?.basis.every((id) => inScope.some((row) => row.id === id))).toBe(true);
  });
});

describe("executor budgets", () => {
  const flaky = (failures: number): ResearchProvider & { calls: number } => ({
    name: "flaky",
    mode: "replay",
    calls: 0,
    async run() {
      this.calls++;
      if (this.calls <= failures) throw new ProviderError("503", true);
      return { evidence: [], externalCalls: 1, costMicroUsd: 10 };
    },
  });

  it("retries a retryable failure once, then succeeds", async () => {
    const rw = new Rewind(new MemoryStore());
    const c = await rw.create(P, compileRules("sunscreen white cast ads") as CreateInvestigationOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    const p = flaky(1);
    const done = await executePlan({ rewind: rw, provider: p, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan.slice(0, 1) });
    expect(done.status).toBe("completed");
    expect(p.calls).toBe(2);
  });

  it("stops at the call budget and reports partial results honestly", async () => {
    const rw = new Rewind(new MemoryStore());
    const c = await rw.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    const done = await executePlan({
      rewind: rw,
      provider: flaky(99),
      projectId: P,
      run,
      scope: c.revision.scope,
      plan: c.revision.plan,
      budget: { maxCalls: 2, maxCostMicroUsd: 1e6, taskTimeoutMs: 1000, retries: 3 },
    });
    expect(done.status).toBe("failed");
    expect(done.stats.externalCalls).toBeLessThanOrEqual(2);
    expect(done.errors.length).toBe(2);
  });

  it.each(["read", "write"])("keeps a provider success when the cache fails on %s", async (failure) => {
    const rw = new Rewind(new MemoryStore());
    const created = await rw.create(P, compileRules("sunscreen white cast ads") as CreateInvestigationOp);
    const run = await rw.startRun(created.investigation.id, 1, "replay");
    const provider = flaky(0);
    const done = await executePlan({
      rewind: rw, provider, projectId: P, run, scope: created.revision.scope, plan: created.revision.plan.slice(0, 1),
      cache: {
        async get() { if (failure === "read") throw new Error("cache unavailable"); return undefined; },
        async set() { if (failure === "write") throw new Error("cache unavailable"); },
      },
    });
    expect(done.status).toBe("completed");
    expect(done.stats.costMicroUsd).toBe(10);
    expect(provider.calls).toBe(1);
  });

  it("serves a repeated identical task from cache", async () => {
    const rw = new Rewind(new MemoryStore());
    const cache = new MemoryResponseCache();
    const provider = new ReplayProvider(fixture);
    for (const _ of [1, 2]) {
      const c = await rw.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
      const run = await rw.startRun(c.investigation.id, 1, "replay");
      await executePlan({ rewind: rw, provider, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan, cache });
    }
    expect(provider.calls).toBe(2); // second investigation hit the cache for both tasks
  });

  it("expires marketplace responses earlier than ads and customer discussions", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const cache = new MemoryResponseCache();
      const rw = new Rewind(new MemoryStore());
      const provider = new ReplayProvider(fixture);
      const operation = compileRules(DEMO_1) as CreateInvestigationOp;
      const run = async () => {
        const c = await rw.create(P, { ...operation, requestedTasks: ["comparable_ads", "consumer_discussions", "price_check"] });
        const r = await rw.startRun(c.investigation.id, 1, "replay");
        return executePlan({ rewind: rw, provider, projectId: P, run: r, scope: c.revision.scope, plan: c.revision.plan, cache });
      };
      expect((await run()).stats.externalCalls).toBe(3);
      vi.setSystemTime(Date.now() + 60 * 60 * 1000);
      const refreshed = await run();
      expect(refreshed.status).toBe("completed");
      expect(refreshed.stats.externalCalls).toBe(1);
      expect(refreshed.stats.cacheHits).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a cancelled run discards results that arrive late", async () => {
    const rw = new Rewind(new MemoryStore());
    const c = await rw.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    const ac = new AbortController();
    const slow = new ReplayProvider(fixture, { latencyMs: 200 });
    const pending = executePlan({ rewind: rw, provider: slow, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan, signal: ac.signal });
    await rw.cancelRun(run.id);
    ac.abort();
    const done = await pending;
    expect(done.status).toBe("cancelled");
    expect((await rw.view(P, c.investigation.id)).evidence).toHaveLength(0);
  });
});

describe("evidence publication failure", () => {
  it.each([
    ["memory", true],
    ["memory", false],
    ["pglite", true],
    ["pglite", false],
  ] as const)("reports failed/partial research on %s (all writes fail: %s)", async (backend, all) => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { SqlStore, coreMigrationSql, pgliteClient } = await import("@scout/rewind");
    const db = backend === "pglite" ? new PGlite() : undefined;
    try {
      if (db) await db.exec(coreMigrationSql());
      const store = db ? new SqlStore(pgliteClient(db as never)) : new MemoryStore();
      const rw = new Rewind(store);
      const c = await rw.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
      const run = await rw.startRun(c.investigation.id, 1, "replay");
      const provider = new ReplayProvider(fixture);
      const persist = store.recordTaskResult.bind(store);
      vi.spyOn(store, "recordTaskResult").mockImplementation(async (record) => {
        if (record.ok && (all || record.kind === "comparable_ads")) throw new Error("storage temporarily unavailable");
        return persist(record);
      });
      const events: ScoutEvent[] = [];
      const result = await executePlan({ rewind: rw, provider, projectId: P, run, scope: c.revision.scope, plan: c.revision.plan, emit: (event) => events.push(event) });
      expect(result.status).toBe(all ? "failed" : "partial");
      expect(result.stats.failures).toBe(all ? 2 : 1);
      expect(result.errors).toHaveLength(all ? 2 : 1);
      expect(provider.calls).toBe(2);
      expect((await rw.getRun(run.id))?.status).toBe(result.status);
      expect(events.at(-1)).toMatchObject({ type: "run.finished", payload: { status: result.status } });
      const records = await store.taskResults(c.investigation.id);
      expect(records.filter((record) => !record.ok)).toHaveLength(all ? 2 : 1);
      const view = await rw.view(P, c.investigation.id);
      expect(view.evidence.some((ev) => ev.taskKind === "comparable_ads")).toBe(false);
      expect(view.evidence.some((ev) => ev.taskKind === "consumer_discussions")).toBe(!all);
    } finally {
      await db?.close();
    }
  });
});

describe("SqlResponseCache (Postgres)", () => {
  it("survives a new executor, is project-scoped, and expires", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { coreMigrationSql, pgliteClient } = await import("@scout/rewind");
    const { SqlResponseCache } = await import("@scout/research");
    const db = new PGlite();
    await db.exec(coreMigrationSql());
    const sql = pgliteClient(db as never);
    const rw = new Rewind(new MemoryStore());
    const provider = new ReplayProvider(fixture);
    const run = async (project: string) => {
      const c = await rw.create(project, compileRules(DEMO_1) as CreateInvestigationOp);
      const r = await rw.startRun(c.investigation.id, 1, "replay");
      return executePlan({ rewind: rw, provider, projectId: project, run: r, scope: c.revision.scope, plan: c.revision.plan, cache: new SqlResponseCache(sql, project) });
    };
    expect((await run("p1")).stats.externalCalls).toBe(2);
    const again = await run("p1");
    expect(again.stats.externalCalls).toBe(0);
    expect(again.stats.cacheHits).toBe(2);
    expect((await run("p2")).stats.externalCalls).toBe(2); // another tenant never sees p1's cache
    await new SqlResponseCache(sql, "p1").set("replay:synthetic|price_check:test", { evidence: [], externalCalls: 1, costMicroUsd: 0 }, "price_check");
    const { rows } = await sql.query<{ ttl: number }>(
      "select extract(epoch from expires_at - fetched_at)::int as ttl from research_cache where project_id = 'p1' order by ttl",
    );
    expect(rows.map((row) => row.ttl)).toEqual([1_800, 21_600, 86_400]);
    const expired = new SqlResponseCache(sql, "p3", -1);
    await expired.set("replay:synthetic|k", { evidence: [], externalCalls: 1, costMicroUsd: 0 });
    expect(await expired.get("replay:synthetic|k")).toBeUndefined();
  });
});

describe("ad variants (real ads repeat the same creative)", () => {
  const ctx = { provider: "p", endpoint: "e", mode: "replay", retrievedAt: "2026-11-30T00:00:00.000Z" } as never;
  const copy = "Sunscreen that feels light on skin, yet strong on sun! SPF 50+ with new age UV filters";
  const ad = (id: string, over: Record<string, unknown> = {}) => ({ id, pageName: "Dot & Key", text: copy, sourceUrl: `https://www.facebook.com/ads/library/?id=${id}`, ...over });

  it("collapses identical copy from one advertiser into one card and says how many it stands for", () => {
    const ev = normaliseAds({ ads: [ad("1"), ad("2"), ad("3"), ad("4", { pageName: "Foxtale" }), ad("5", { text: "A completely different creative about SPF 30 and a matte finish" })] }, ctx, []);
    expect(ev).toHaveLength(3);
    expect(ev[0]!.attributes.variants).toBe(3);
    expect(ev.find((e) => e.attributes.brand === "Foxtale")!.attributes.variants).toBeUndefined();
    expect(ev.filter((e) => e.attributes.brand === "Dot & Key")).toHaveLength(2);
  });

  it("is case and whitespace insensitive, keeps the first one, and never merges ads that have no copy", () => {
    const ev = normaliseAds({ ads: [ad("1"), ad("2", { text: copy.toUpperCase().replace(/ /g, "  ") }), ad("3", { text: "" }), ad("4", { text: "" })] }, ctx, []);
    expect(ev.map((e) => e.url)).toEqual(["https://www.facebook.com/ads/library/?id=1", "https://www.facebook.com/ads/library/?id=3", "https://www.facebook.com/ads/library/?id=4"]);
    expect(ev[0]!.attributes.variants).toBe(2);
  });
});

describe("synthesis with no angle: who is advertising", () => {
  const scope = (topics: string[] = []) => Scope.parse({ objective: "x", category: "credit card", topics });
  let n = 0;
  const ad = (brand: string | undefined, applicability: EvidenceView["applicability"] = "active"): EvidenceView =>
    ({
      id: `ev_ad${n++}`,
      taskKind: "comparable_ads",
      claimType: "observation",
      title: `${brand ?? "?"}: ad`,
      snippet: "",
      url: `https://example.org/${n}`,
      attributes: brand ? { brand } : {},
      provenance: { provider: "t", endpoint: "e", retrievedAt: "2026-11-30T00:00:00Z", mode: "live" },
      contentHash: `h${n}`,
      applicability,
    }) as EvidenceView;

  it("counts advertisers and names the ones that repeat, citing every ad it counted", () => {
    const ads = [ad("Google"), ad("Google"), ad("Google"), ad("PayPal"), ad("paypal "), ad("Wint Wealth"), ad("Funda")];
    const [i] = synthesise(ads, scope());
    expect(i!.claimType).toBe("inferred_pattern");
    expect(i!.text).toBe("7 comparable ads come from 4 advertisers. Most frequent: Google (3), PayPal (2).");
    expect(i!.basis).toEqual(ads.map((a) => a.id));
  });

  it("says so when nobody repeats, and when only one advertiser appears", () => {
    expect(synthesise([ad("A"), ad("B"), ad("C")], scope())[0]!.text).toBe("3 comparable ads come from 3 advertisers; none appears more than once.");
    expect(synthesise([ad("Solo"), ad("Solo"), ad("Solo")], scope())[0]!.text).toBe("3 comparable ads come from 1 advertiser. Most frequent: Solo (3).");
  });

  it("stays quiet when there is too little to count, ignores unnamed and hidden ads, and never runs when an angle was named", () => {
    expect(synthesise([ad("A"), ad("B")], scope())).toEqual([]);
    expect(synthesise([ad("A"), ad("B"), ad(undefined), ad("C", "excluded")], scope())).toEqual([]);
    expect(synthesise([ad("A"), ad("A"), ad("B"), ad("C")], scope(["fees"])).some((i) => /advertisers/.test(i.text))).toBe(false);
  });
});


it("uses the selected market in the actual discussion request", () => {
  const { scope } = compileRules(DEMO_1) as CreateInvestigationOp;
  const india = tregRequest("consumer_discussions", applyPatch(scope, { market: "IN" }));
  const us = tregRequest("consumer_discussions", applyPatch(scope, { market: "US" }));
  expect(india.query?.query).toMatch(/ india$/);
  expect(us.query?.query).toMatch(/ united states$/);
  expect(us.query?.query).not.toContain("india");
});

it("does not serve a different project's cached response", async () => {
  const rw = new Rewind(new MemoryStore());
  const provider = new ReplayProvider(fixture);
  const cache = new MemoryResponseCache();
  for (const projectId of ["tenant-a", "tenant-b"]) {
    const c = await rw.create(projectId, compileRules(DEMO_1) as CreateInvestigationOp);
    const run = await rw.startRun(c.investigation.id, 1, "replay");
    const done = await executePlan({ rewind: rw, provider, projectId, run, scope: c.revision.scope, plan: c.revision.plan, cache });
    expect(done.stats.externalCalls).toBe(2);
  }
  expect(provider.calls).toBe(4);
});

it("cancelling one identical concurrent run does not abort another", async () => {
  const rewind = new Rewind(new MemoryStore());
  const a = await rewind.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
  const b = await rewind.create(P, compileRules(DEMO_1) as CreateInvestigationOp);
  const runA = await rewind.startRun(a.investigation.id, 1, "replay");
  const runB = await rewind.startRun(b.investigation.id, 1, "replay");
  let entered!: () => void;
  const firstEntered = new Promise<void>(r => { entered = r; });
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  let calls = 0;
  const provider: ResearchProvider = { name: "cancel-isolation", mode: "replay", async run(_kind, _scope, signal) {
    calls++; entered(); await gate;
    if (signal.aborted) throw new ProviderError("aborted", false);
    return { evidence: [], externalCalls: 1, costMicroUsd: 0 };
  } };
  const ac = new AbortController();
  const first = executePlan({ rewind, provider, projectId: P, run: runA, scope: a.revision.scope, plan: a.revision.plan.slice(0, 1), signal: ac.signal });
  await firstEntered;
  const second = executePlan({ rewind, provider, projectId: P, run: runB, scope: b.revision.scope, plan: b.revision.plan.slice(0, 1) });
  await new Promise<void>(r => setImmediate(r));
  ac.abort(); release();
  const [cancelled, completed] = await Promise.all([first, second]);
  expect(cancelled.status).toBe("cancelled");
  expect(completed.status).toBe("completed");
  expect(calls).toBe(2);
});
