import { describe, expect, it } from "vitest";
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

  it("rejects a malformed date", async () => {
    const res = await (await make()).inject({ method: "POST", url: "/v1/weekly-move", payload: { query: "Masala & Co. Café", today: "5 Dec" } });
    expect(res.statusCode).toBe(400);
  });
});
