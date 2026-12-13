import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { StreetReport } from "@scout/contracts";
import { ToolError, createReplayTools, type OnboardingFixture, type OnboardingTools } from "@scout/onboarding";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { createLimits } from "../src/ai/index.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));

const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), ...over });
const ask = (app: Awaited<ReturnType<typeof make>>, query: unknown) => app.inject({ method: "POST", url: "/v1/street-report", payload: { query } });

describe("Gali Report API (STREET-01)", () => {
  it("answers without a project or sign-in, labelled replay, and reuses the report for the same words", async () => {
    let searches = 0;
    const base = createReplayTools(sample);
    const counting: OnboardingTools = { ...base, async mapsSearch(q) { searches++; return base.mapsSearch(q); } };
    const app = await make({ onboardingTools: counting });
    const first = await ask(app, "Masala & Co. Café, Indiranagar");
    expect(first.statusCode).toBe(201);
    const report = StreetReport.parse(first.json());
    expect(report).toMatchObject({ mode: "replay", shop: { title: "Masala & Co. Café", rank: 3 } });
    expect(searches).toBe(2);

    const again = await ask(app, "  masala & co. café,   indiranagar ");
    expect(again.statusCode).toBe(200);
    expect(again.headers["x-scout-cache"]).toBe("hit");
    expect(again.json().id).toBe(report.id);
    expect(searches).toBe(2);
  });

  it("explains a shop it cannot find, and an empty request", async () => {
    const app = await make();
    const missing = await ask(app, "Nowhere Bakery, Atlantis");
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.message).toMatch(/Google Maps/);
    expect((await ask(app, "")).statusCode).toBe(400);
  });

  it("is rate limited per visitor, and reports an exhausted research budget as such", async () => {
    const limited = await make({ runLimits: createLimits({ perIpPerMinute: 1, dailyCalls: 100 }) });
    expect((await ask(limited, "Masala & Co. Café")).statusCode).toBe(201);
    expect((await ask(limited, "Masala & Co. Café, Indiranagar")).statusCode).toBe(429);

    const broke: OnboardingTools = { ...createReplayTools(sample), async mapsSearch() { throw new ToolError("Today's live research budget for this site is used up.", 429); } };
    const res = await ask(await make({ onboardingTools: broke }), "Masala & Co. Café");
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe("budget_exceeded");
  });

  it("says plainly when no research tools are configured", async () => {
    const res = await ask(await make({ onboardingTools: undefined }), "Masala & Co. Café");
    expect(res.statusCode).toBe(503);
  });
});

describe("shop lookup fast path", () => {
  const lookup = (app: Awaited<ReturnType<typeof make>>, query = "Masala & Co. Café, Indiranagar") =>
    app.inject({ method: "POST", url: "/v1/shop-lookup", payload: { query } });
  it("only looks up identity, shares concurrent work and caches successful results", async () => {
    let searches = 0;
    const base = createReplayTools(sample);
    const app = await make({ onboardingTools: { ...base,
      async mapsSearch(q) { searches++; await new Promise(resolve => setTimeout(resolve, 30)); return base.mapsSearch(q); },
      async mapsReviews() { throw new Error("reviews must not run"); },
      async adsSearch() { throw new Error("ads must not run"); },
    } });
    const [a, b] = await Promise.all([lookup(app), lookup(app)]);
    expect(a.statusCode).toBe(200); expect(b.statusCode).toBe(200);
    expect(a.json()).toMatchObject({ mode: "replay", shop: { title: "Masala & Co. Café" } });
    expect(a.json()).toEqual(b.json()); expect(searches).toBe(1);
    expect([a.headers["x-scout-cache"], b.headers["x-scout-cache"]].sort()).toEqual(["joined", "miss"]);
    expect((await lookup(app)).headers["x-scout-cache"]).toBe("hit");
    expect(searches).toBe(1);
    await app.close();
  });
  it("rejects unknown shops, preserves rate limits and does not cache failures", async () => {
    const app = await make({ runLimits: createLimits({ perIpPerMinute: 1, dailyCalls: 100 }) });
    expect((await lookup(app, "Nowhere Bakery, Atlantis")).statusCode).toBe(400);
    expect((await lookup(app)).statusCode).toBe(429);
    await app.close();
  });
});

describe("weekly move API (GROW-01)", () => {
  it("answers 'what should I promote this week' signed out, reusing the cached street report", async () => {
    const app = await make();
    const first = await app.inject({ method: "POST", url: "/v1/weekly-move", payload: { query: "Masala & Co. Café, Indiranagar", today: "2026-12-05" } });
    expect(first.statusCode).toBe(201);
    const { report, move } = first.json();
    expect(move).toMatchObject({ reportId: report.id, promote: { hook: "filter coffee" }, occasion: { name: "Christmas" } });

    const report2 = await ask(app, "Masala & Co. Café, Indiranagar");
    expect(report2.headers["x-scout-cache"]).toBe("hit");
    expect(report2.json().id).toBe(report.id);
  });

  it("streams the steps as they happen, then the same answer (NDJSON)", async () => {
    const app = await make();
    const res = await app.inject({ method: "POST", url: "/v1/weekly-move/stream", payload: { query: "Masala & Co. Café, Indiranagar", today: "2026-12-05" } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/event-stream");
    const lines = res.body.split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
    const steps = lines.filter((l) => l.type === "step").map((l) => `${l.step}:${l.state}`);
    expect(steps[0]).toBe("locate:start");
    expect(steps).toEqual(expect.arrayContaining(["locate:done", "street:done", "reviews:done"]));
    expect(lines.find((l) => l.step === "locate" && l.state === "done").shop.title).toBeTruthy();
    const last = lines.at(-1);
    expect(last.type).toBe("result");
    expect(last.move).toMatchObject({ reportId: last.report.id });
  });

  it("streams over a real HTTP server: the first line arrives at once and the response ends", async () => {
    // app.inject never fired the request's "close" early, so it missed the prod bug (200, then nothing, never ended).
    const app = await make();
    await app.listen({ port: 0, host: "127.0.0.1" });
    try {
      const { port } = app.server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${port}/v1/weekly-move/stream`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "Masala & Co. Café, Indiranagar" }), signal: AbortSignal.timeout(10_000) });
      const lines = (await res.text()).split("\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
      expect(lines[0]).toMatchObject({ type: "step", step: "locate", state: "start" });
      expect(lines.at(-1).type).toBe("result");
    } finally {
      await app.close();
    }
  });

  it("streams an error line for a shop Maps cannot find", async () => {
    const res = await (await make()).inject({ method: "POST", url: "/v1/weekly-move/stream", payload: { query: "zzqx no such shop anywhere" } });
    const last = JSON.parse(res.body.trim().split("\n").filter((l) => l.startsWith("data: ")).at(-1)!.slice(6));
    expect(last.type).toBe("error");
    expect(last.message).toBeTruthy();
  });

  it("rejects a malformed date", async () => {
    const res = await (await make()).inject({ method: "POST", url: "/v1/weekly-move", payload: { query: "Masala & Co. Café", today: "5 Dec" } });
    expect(res.statusCode).toBe(400);
  });
});

describe("nearby shop accuracy and isolation", () => {
  it("never sends the previous caller's coordinates back on a shared cell hit", async () => {
    const searches: string[] = [];
    const app = await make({ onboardingTools: {
      ...createReplayTools(sample),
      async mapsSearch(query) {
        searches.push(query);
        return { costMicro: 0, places: [
          { title: "North", lat: 28.36705, lng: 79.430421 },
          { title: "South", lat: 28.367, lng: 79.430421 },
        ] };
      },
    } });
    try {
      const find = (lat: number) => app.inject({ method: "POST", url: "/v1/shops-here", payload: { lat, lng: 79.430421, accuracyM: 12 } });
      const first = await find(28.367041);
      const second = await find(28.367012);
      expect(first.statusCode).toBe(200);
      expect(second.headers["x-scout-cache"]).toBe("hit");
      expect(searches).toEqual(["shops near 28.36700,79.43040"]);
      expect(first.json().shops[0]).toMatchObject({ title: "North", distanceM: 1 });
      expect(second.json().shops[0]).toMatchObject({ title: "South", distanceM: 1 });
      expect(second.json().lat).toBe(28.367012);
      expect(second.headers["cache-control"]).toContain("no-store");
    } finally { await app.close(); }
  });
  it("refuses a location less precise than the entire search radius before spending", async () => {
    let calls = 0;
    const base = createReplayTools(sample);
    const app = await make({ onboardingTools: { ...base, async mapsSearch(q) { calls++; return base.mapsSearch(q); } } });
    try {
      const res = await app.inject({ method: "POST", url: "/v1/shops-here", payload: { lat: 28.367, lng: 79.43, accuracyM: 2100 } });
      expect(res.statusCode).toBe(400);
      expect(calls).toBe(0);
    } finally { await app.close(); }
  });
});

describe("review sorting by a model", () => {
  const ask = async (mode: "replay" | "live") => {
    let calls = 0;
    // live mode also reads OpenStreetMap; no network here
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    const app = await make({
      onboardingTools: { ...createReplayTools(sample), mode },
      reviewSorter: async () => { calls++; return []; },
    });
    const res = await app.inject({ method: "POST", url: "/v1/street-report", payload: { query: sample.place.title } });
    expect(res.statusCode).toBe(201);
    await app.close();
    vi.unstubAllGlobals();
    return calls;
  };

  it("never calls the model in replay, so a recorded report stays offline", async () => {
    expect(await ask("replay")).toBe(0);
  });

  it("calls it for a live report", async () => {
    expect(await ask("live")).toBe(1);
  });
});

