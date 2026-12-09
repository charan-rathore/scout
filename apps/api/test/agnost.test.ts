import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import Fastify from "fastify";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { describeOutput, exportAllowed, registerAgnost, type AgnostTurn } from "../src/agnost.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const ENV = { AGNOST_PROJECT_ID: "00000000-0000-0000-0000-000000000000" };
const collect = () => { const turns: AgnostTurn[] = []; return { turns, sink: { record: (t: AgnostTurn) => void turns.push(t) } }; };

describe("Agnost export gate", () => {
  it("only test workspaces, and never with an empty prefix", () => {
    expect(exportAllowed("agnost-test-1", "agnost-test-")).toBe(true);
    expect(exportAllowed("demo", "agnost-test-")).toBe(false);
    expect(exportAllowed("phone-abc", "agnost-test-")).toBe(false);
    expect(exportAllowed("agnost-test-1", "")).toBe(false);
    expect(exportAllowed(undefined, "agnost-test-")).toBe(false);
  });
  it("is off with no project id and no sink", async () => {
    expect(registerAgnost(Fastify(), { env: {} })).toBe(false);
  });
  it("describes the answer in one line", () => {
    expect(describeOutput(201, { investigation: { title: "Bakery ads" }, revision: { number: 2 } })).toBe("Bakery ads (revision 2)");
    expect(describeOutput(201, { move: { spoken: "Promote the festival box." } })).toBe("Promote the festival box.");
    expect(describeOutput(422, { error: { message: "Open an investigation first." } })).toBe("Open an investigation first.");
  });
});

describe("Agnost export on the real routes (replay mode)", () => {
  const make = async (env: Record<string, string | undefined>) => {
    const c = collect();
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", agnost: { env, sink: c.sink } });
    return { app, ...c };
  };
  const say = (app: Awaited<ReturnType<typeof make>>["app"], project: string, text: string) =>
    app.inject({ method: "POST", url: "/v1/investigations", headers: { "x-scout-project": project }, payload: { text, idempotencyKey: `k-${Math.random().toString(36).slice(2, 12)}` } });

  it("sends one turn for a test workspace with user, conversation, input, output, success and agent", async () => {
    const { app, turns } = await make(ENV);
    const res = await say(app, "agnost-test-bakery", "Find similar Indian bakery ads and check what customers complain about.");
    expect(res.statusCode).toBe(201);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ userId: "agnost-test-bakery", agentName: "scout-instruction", success: true, input: "Find similar Indian bakery ads and check what customers complain about." });
    expect(turns[0]!.conversationId).toBe(`scout-inv-${res.json().investigation.id}`);
    expect(turns[0]!.output.length).toBeGreaterThan(0);
  });
  it("keeps a revise in the same conversation as the instruction that opened it", async () => {
    const { app, turns } = await make(ENV);
    const res = await say(app, "agnost-test-sweets", "Find similar Indian sweet shop ads and check what customers complain about.");
    const id = res.json().investigation.id as string;
    await app.inject({ method: "POST", url: `/v1/investigations/${id}/revise`, headers: { "x-scout-project": "agnost-test-sweets" }, payload: { text: "only the last month", baseRevision: 1, idempotencyKey: "k-revise-0001" } });
    expect(turns.map((t) => t.agentName)).toEqual(["scout-instruction", "scout-revise"]);
    expect(new Set(turns.map((t) => t.conversationId)).size).toBe(1);
  });
  it("sends nothing for other workspaces (demo, customer, phone calls)", async () => {
    const { app, turns } = await make(ENV);
    await say(app, "demo", "Find similar Indian grocery ads.");
    await say(app, "phone-abc123", "Find similar Indian grocery ads.");
    await say(app, "kirana-sharma", "Find similar Indian grocery ads.");
    expect(turns).toEqual([]);
  });
  it("changes nothing when the project id is not set", async () => {
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", agnost: { env: {} } });
    expect((await say(app, "agnost-test-x", "Find similar Indian bakery ads.")).statusCode).toBe(201);
  });
  it("reports a failed turn as unsuccessful", async () => {
    const { app, turns } = await make(ENV);
    const r = await app.inject({ method: "POST", url: "/v1/investigations/does-not-exist/revise", headers: { "x-scout-project": "agnost-test-z" }, payload: { text: "only the last month", baseRevision: 1, idempotencyKey: "k-revise-0002" } });
    expect(r.statusCode).toBeGreaterThanOrEqual(400);
    expect(turns).toHaveLength(1);
    expect(turns[0]).toMatchObject({ success: false, agentName: "scout-revise" });
  });
  it("a throwing sink never breaks the request", async () => {
    const bad = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", agnost: { env: ENV, sink: { record: () => { throw new Error("boom"); } } } });
    expect((await say(bad, "agnost-test-y", "Find similar Indian bakery ads.")).statusCode).toBe(201);
  });
});
