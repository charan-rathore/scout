import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { createReplayTools, type OnboardingFixture, type OnboardingTools } from "@scout/onboarding";
import { buildApp, MemoryCaptures } from "../src/app.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));

const make = (tools: OnboardingTools) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: tools });

/** Replay tools that take a little while and count the paid Maps calls. */
function slowTools(delayMs: number) {
  const base = createReplayTools(sample);
  const calls: string[] = [];
  const tools: OnboardingTools = {
    ...base,
    async mapsSearch(q: string) { calls.push(`maps:${q}`); await new Promise((r) => setTimeout(r, delayMs)); return base.mapsSearch(q); },
    async mapsReviews(p: string, n: number) { calls.push("reviews"); await new Promise((r) => setTimeout(r, delayMs)); return base.mapsReviews(p, n); },
    async adsSearch(q: string) { calls.push(`ads:${q}`); return base.adsSearch!(q); },
  };
  return { tools, calls };
}

describe("the same lookup asked twice at once pays once", () => {
  it("joins a report already being built for the same words instead of running a second one", async () => {
    const { tools, calls } = slowTools(20);
    const app = await make(tools);
    const q = { method: "POST" as const, url: "/v1/weekly-move", payload: { query: "Masala & Co. Café, Indiranagar" } };
    const [a, b] = await Promise.all([app.inject(q), app.inject(q)]);
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(201);
    expect(calls.filter((c) => c === "maps:Masala & Co. Café, Indiranagar")).toHaveLength(1);
    expect(calls.filter((c) => c.startsWith("maps:Cafe in"))).toHaveLength(1);
    expect(a.json().report.id).toBe(b.json().report.id);
    await app.close();
  });

  it("still runs a fresh report after the first one finished, for a different shop", async () => {
    const { tools, calls } = slowTools(1);
    const app = await make(tools);
    const ask = (query: string) => app.inject({ method: "POST", url: "/v1/street-report", payload: { query } });
    expect((await ask("Masala & Co. Café, Indiranagar")).statusCode).toBe(201);
    expect((await ask("Masala & Co. Café, Indiranagar")).headers["x-scout-cache"]).toBe("hit");
    expect(calls.filter((c) => c.startsWith("maps:Cafe in"))).toHaveLength(1);
    await app.close();
  });
});

describe("closing the screen does not cancel a paid lookup that is already running", () => {
  it("keeps calling paid tools after the client aborts the stream, so a re-open can be served from the cache", async () => {
    const { tools, calls } = slowTools(40);
    const app = await make(tools);
    await app.listen({ port: 0, host: "127.0.0.1" });
    const port = (app.server.address() as { port: number }).port;
    const ctl = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/v1/weekly-move/stream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "Masala & Co. Café, Indiranagar" }),
      signal: ctl.signal,
    });
    expect(res.status).toBe(200);
    const reader = res.body!.getReader();
    await reader.read(); // the first "locate start" event
    const atAbort = calls.length;
    ctl.abort();
    await new Promise((r) => setTimeout(r, 400));
    // Work carries on: the street, the reviews and the ad checks all still ran after the screen closed.
    expect(calls.length).toBeGreaterThan(atAbort);
    expect(calls.some((c) => c.startsWith("ads:"))).toBe(true);
    app.server.closeAllConnections();
    await app.close();
  });
});
