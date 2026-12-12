import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, trimForFixture, type ReplayFixture } from "@scout/research";
import type { InvestigationView } from "@scout/contracts";
import { buildApp, MemoryCaptures } from "../src/app.js";

const path = new URL("../../../evals/fixtures/captured-sunscreen.json", import.meta.url);
const raw = readFileSync(path, "utf8");
const fixture: ReplayFixture = JSON.parse(raw);
const H = { "x-scout-project": "captured-demo" };

async function settle(app: Awaited<ReturnType<typeof buildApp>>, id: string, rev: number) {
  for (let i = 0; i < 100; i++) {
    const v = (await app.inject({ method: "GET", url: `/v1/investigations/${id}?revision=${rev}`, headers: H })).json() as InvestigationView;
    if (v.run && v.run.status !== "running") return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("run never finished");
}

describe("the demo journey on real captured Treg data", () => {
  it("is a captured fixture with no personal fields in it", () => {
    expect(fixture.origin).toBe("captured");
    expect(Object.keys(fixture.tasks).sort()).toEqual(["comparable_ads", "consumer_discussions", "price_check", "search_trends"]);
    // Everything beyond the note is provider data: no author names, avatars or thumbnails may be committed.
    const data = JSON.stringify(fixture.tasks);
    expect(data).not.toMatch(/"(author|author_fullname|pageProfilePicture|profilePicture|thumbnail)"/);
  });

  it("trimming is stable: trimming the committed fixture again changes nothing", () => {
    for (const kind of ["comparable_ads", "consumer_discussions", "price_check", "search_trends"] as const) {
      expect(trimForFixture(kind, fixture.tasks[kind])).toEqual(fixture.tasks[kind]);
    }
  });

  it("creates, revises, reuses customer research and links every card to a real source host", async () => {
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory" });
    const first = (await app.inject({ method: "POST", url: "/v1/investigations", headers: H, payload: { text: "Find similar Indian sunscreen ads and check whether customers actually complain about white cast.", idempotencyKey: "captured-create-01" } })).json() as InvestigationView;
    const v1 = await settle(app, first.investigation.id, 1);
    expect(v1.run!.status).toBe("completed");
    expect(v1.evidence.every((e) => e.provenance.mode === "replay")).toBe(true); // recorded, never presented as live

    const rev = await app.inject({ method: "POST", url: `/v1/investigations/${first.investigation.id}/revise`, headers: H, payload: { text: "Actually, focus on products below ₹500, but keep the earlier customer research.", baseRevision: 1, idempotencyKey: "captured-revise-01" } });
    expect(rev.statusCode).toBe(201);
    const v2 = await settle(app, first.investigation.id, 2);
    expect(v2.run!.stats.externalCalls).toBe(2);
    expect(v2.revision.summary).toContain("Customer research retained.");

    const hosts = new Set(v2.evidence.map((e) => new URL(e.url).hostname.replace(/^www\./, "")));
    expect([...hosts].every((h) => ["facebook.com", "reddit.com", "amazon.in"].includes(h))).toBe(true);
    const kinds = new Set(v2.evidence.map((e) => e.taskKind));
    expect(kinds).toEqual(new Set(["comparable_ads", "consumer_discussions", "price_check"]));
    expect(v2.evidence.filter((e) => e.taskKind === "consumer_discussions").length).toBeGreaterThanOrEqual(20);
    expect(v2.insights.length).toBeGreaterThan(0);
    const ids = new Set(v2.evidence.map((e) => e.id));
    expect(v2.insights.every((i) => i.basis.length > 0 && i.basis.every((b) => ids.has(b)))).toBe(true); // every claim cites real cards
  });
});
