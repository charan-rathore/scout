import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildStreetReport, createReplayTools, once, type OnboardingFixture, type OnboardingTools } from "../src/index.js";

const fx: OnboardingFixture = JSON.parse(readFileSync(new URL("../fixtures/sample-business.json", import.meta.url), "utf8"));
const at = () => new Date("2026-12-12T08:00:00Z");

describe("the street report survives provider trouble", () => {
  it("retries a lookup that fails once, and finds the shop", async () => {
    const base = createReplayTools(fx);
    let calls = 0;
    const tools: OnboardingTools = { ...base, async mapsSearch(q, s) {
      calls++;
      if (calls === 1) throw new Error("ETIMEDOUT");
      return base.mapsSearch(q, s);
    } };
    const report = await buildStreetReport({ query: fx.place.title, tools, now: at });
    expect(report.shop.title).toBe(fx.place.title);
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it("answers without the street when the street search keeps failing", async () => {
    const base = createReplayTools(fx);
    let first = true;
    const tools: OnboardingTools = { ...base, async mapsSearch(q, s) {
      if (first) { first = false; return base.mapsSearch(q, s); } // finding the shop works
      throw new Error("503 from provider"); // the street search does not, twice
    } };
    const report = await buildStreetReport({ query: fx.place.title, tools, now: at });
    expect(report.shop.title).toBe(fx.place.title);
    expect(report.rivals.length).toBe(0);
    expect(report.notes.join(" ")).toMatch(/could not be read/);
  });

  it("does not retry an owner's own mistake", async () => {
    let n = 0;
    await expect(once(async () => { n++; throw Object.assign(new Error("aborted"), { name: "AbortError" }); })).rejects.toThrow();
    expect(n).toBe(1);
  });
});
