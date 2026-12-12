import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildStreetReport, createReplayTools, StageError, auditStages, type OnboardingFixture, type StageRecord } from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const policy = { mode: "replay" as const, web: false, ads: true, osm: false, maxMicroUsd: 0 };
const ok = (over: Partial<StageRecord> = {}): StageRecord => ({ stage: "locate", outcome: "ran", calls: 0, microUsd: 0, found: 1, ...over });
/** One clean record per stage, so a test can break exactly one thing. */
const clean = (): StageRecord[] => [
  ok(),
  ok({ stage: "street", found: 6 }),
  ok({ stage: "reviews", found: 8 }),
  ok({ stage: "ads", found: 3 }),
  ok({ stage: "web", outcome: "skipped", reason: "no key", found: 0 }),
  ok({ stage: "osm", outcome: "skipped", reason: "off in replay", found: 0 }),
];

describe("per-stage process health", () => {
  it("passes a run where every stage says what it did", () => {
    expect(auditStages(clean(), policy).fatal).toEqual([]);
  });

  it("fails a run where a stage reports nothing at all", () => {
    const audit = auditStages(clean().filter((r) => r.stage !== "web"), policy);
    expect(audit.fatal.join(" ")).toContain("web reported nothing");
  });

  it("fails a stage that says it ran but found nothing", () => {
    const records = clean().map((r) => (r.stage === "reviews" ? { ...r, found: 0 } : r));
    expect(auditStages(records, policy).fatal.join(" ")).toContain("reviews said it ran but found nothing");
  });

  it("fails a skip with no reason", () => {
    const records = clean().map((r) => (r.stage === "web" ? { ...r, reason: " " } : r));
    expect(auditStages(records, policy).fatal.join(" ")).toContain("web was skipped without a reason");
  });

  it("fails a provider call in replay, and a stage that touched a provider it was not allowed", () => {
    const spent = clean().map((r) => (r.stage === "street" ? { ...r, calls: 1, microUsd: 5000 } : r));
    expect(auditStages(spent, policy).fatal.join(" ")).toContain("spent money in replay mode");
    const live = { ...policy, mode: "live" as const };
    const rogue = clean().map((r) => (r.stage === "web" ? { ...r, outcome: "ran" as const, calls: 2, microUsd: 20000, found: 3 } : r));
    expect(auditStages(rogue, live).fatal.join(" ")).toContain("web called a provider");
  });

  it("fails a live run that made no provider call to find the shop", () => {
    expect(auditStages(clean(), { ...policy, mode: "live" as const }).fatal.join(" ")).toContain("cannot have come from a live lookup");
  });

  it("fails a run that spent past its ceiling, and reports a short stage without hiding it", () => {
    const live = { ...policy, mode: "live" as const, maxMicroUsd: 3000 };
    const spent = clean().map((r) => (r.stage === "street" ? { ...r, calls: 1, microUsd: 5000 } : r));
    expect(auditStages(spent, live).fatal.join(" ")).toContain("over its 3000 micro-USD ceiling");
    const short = clean().map((r) => (r.stage === "reviews" ? { ...r, outcome: "short" as const, found: 0, reason: "no reviews came back" } : r));
    const audit = auditStages(short, policy);
    expect(audit.fatal).toEqual([]);
    expect(audit.degraded.join(" ")).toContain("reviews fell short");
  });
});

describe("the real pipeline records its stages", () => {
  it("records all six stages on the replay sample, with no spend and no violations", async () => {
    let audit: Awaited<ReturnType<typeof buildStreetReport>> extends never ? never : any;
    await buildStreetReport({ query: "Masala & Co. Café, Indiranagar", tools: createReplayTools(fx), now: () => new Date("2026-12-05T10:00:00Z"), onStages: (a) => { audit = a; } });
    expect(audit.records.map((r: StageRecord) => r.stage)).toEqual(["locate", "street", "reviews", "ads", "web", "osm"]);
    expect(audit.fatal).toEqual([]);
    expect(audit.calls).toBe(0);
    expect(audit.microUsd).toBe(0);
  });

  it("marks the reviews stage short, not green, when the call returns nothing", async () => {
    const base = createReplayTools(fx);
    const tools = { ...base, mapsReviews: async () => ({ reviews: [], costMicro: 0, callId: "test" }) };
    let audit: any;
    const report = await buildStreetReport({ query: "Masala & Co. Café, Indiranagar", tools, now: () => new Date("2026-12-05T10:00:00Z"), onStages: (a) => { audit = a; } });
    expect(audit.degraded.join(" ")).toContain("reviews fell short");
    expect(report.reviewsRead).toBe(0);
  });

  it("refuses to answer when a stage goes rogue", async () => {
    const base = createReplayTools(fx);
    const tools = { ...base, mapsSearch: async (q: string) => ({ ...(await base.mapsSearch(q)), costMicro: 7000 }) };
    await expect(buildStreetReport({ query: "Masala & Co. Café, Indiranagar", tools, now: () => new Date("2026-12-05T10:00:00Z") }))
      .rejects.toBeInstanceOf(StageError);
  });
});
