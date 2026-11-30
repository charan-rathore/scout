import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, queriesFor, type ReplayFixture, type ResearchProvider } from "@scout/research";
import type { InvestigationView, Scope } from "@scout/contracts";
import { buildApp, MemoryCaptures } from "../src/app.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const H = { "x-scout-project": "subject-test" };
const SAMPLE = { url: "https://fixtures.scout.invalid/ads/kesari-skin", title: "Kesari Skin sunscreen ad (sample)", selectedText: "Tired of the white cast? Invisible in 10 seconds.", playbackSeconds: 3, source: "web" };

/** Records the exact search each provider call is asked to make. */
function spy() {
  const inner = new ReplayProvider(fixture);
  const asked: Array<{ kind: string; query: string; scope: Scope }> = [];
  const provider: ResearchProvider = {
    name: inner.name,
    mode: inner.mode,
    run: (kind, scope, signal) => {
      asked.push({ kind, query: queriesFor(kind, scope), scope });
      return inner.run(kind, scope, signal);
    },
  };
  return { provider, asked };
}

async function ask(text: string, withCapture: boolean) {
  const { provider, asked } = spy();
  const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider, captures: new MemoryCaptures(), storeKind: "memory" });
  const cap = withCapture ? (await app.inject({ method: "POST", url: "/v1/captures", headers: H, payload: SAMPLE })).json().id : undefined;
  const res = await app.inject({ method: "POST", url: "/v1/investigations", headers: H, payload: { text, captureId: cap, idempotencyKey: `subject-${Math.random().toString(36).slice(2, 12)}` } });
  const view = res.json() as InvestigationView;
  for (let i = 0; i < 100 && asked.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  return { status: res.statusCode, view, asked };
}

describe("any subject goes through the whole API path, and the attached sample does not hijack it", () => {
  it("a credit-card style ad with the sunscreen sample attached searches for credit, not sunscreen or white cast", async () => {
    const { status, view, asked } = await ask("I really like the Indiranagar का गुंडा है credit ad. Can you see if there are similar ads?", true);
    expect(status).toBe(201);
    expect(view.revision.scope.category).toBe("credit");
    expect(view.revision.scope.topics).toEqual([]);
    expect(view.investigation.title).toMatch(/^Credit ads/);
    expect(asked.length).toBeGreaterThan(0);
    for (const a of asked) expect(a.query.toLowerCase()).not.toMatch(/sunscreen|white cast/);
    expect(asked.some((a) => a.query.toLowerCase().includes("credit"))).toBe(true);
  });

  it.each([
    ["show me ads for running shoes and what customers say about sizing", "running shoes"],
    ["find similar food delivery app ads", "food delivery app"],
  ])("%s", async (text, subject) => {
    const { status, view, asked } = await ask(text, true);
    expect(status).toBe(201);
    expect(view.revision.scope.category).toBe(subject);
    for (const a of asked) expect(a.query.toLowerCase()).toContain(subject.split(" ")[0]!);
  });

  it("\"find more like this\" still searches for what the capture is", async () => {
    const { view } = await ask("find more like this", true);
    expect(view.revision.scope.category).toBe("sunscreen");
  });

  it("with nothing to go on it asks, without offering beauty categories", async () => {
    const { status, view } = await ask("find similar ads", false);
    expect(status).toBe(422);
    const err = (view as unknown as { error: { code: string; message: string; details?: { options?: string[] } } }).error;
    expect(err.code).toBe("clarification_needed");
    expect(err.message).not.toMatch(/sunscreen|moisturi|serum|face wash/i);
    expect(err.details?.options ?? []).toEqual([]);
  });

  it("with no angle named, the board still says something true: who is advertising", async () => {
    const { provider } = spy();
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider, captures: new MemoryCaptures(), storeKind: "memory" });
    const first = (await app.inject({ method: "POST", url: "/v1/investigations", headers: H, payload: { text: "find similar sunscreen ads", idempotencyKey: "no-angle-insight-01" } })).json() as InvestigationView;
    expect(first.revision.scope.topics).toEqual([]);
    let v = first;
    for (let i = 0; i < 100 && (!v.run || v.run.status === "running"); i++) {
      await new Promise((r) => setTimeout(r, 10));
      v = (await app.inject({ method: "GET", url: `/v1/investigations/${first.investigation.id}`, headers: H })).json() as InvestigationView;
    }
    const insight = v.insights.find((i) => /comparable ads come from \d+ advertisers?/.test(i.text));
    expect(insight, JSON.stringify(v.insights)).toBeDefined();
    const ids = new Set(v.evidence.map((e) => e.id));
    expect(insight!.basis.length).toBeGreaterThan(0);
    expect(insight!.basis.every((b) => ids.has(b))).toBe(true);
  });
});
