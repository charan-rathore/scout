import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { describe, expect, it } from "vitest";
import { Accounts } from "../src/accounts.js";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { applyMigrations } from "../src/migrations.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const auth = { origin: "https://scout.local.test", supabaseUrl: "https://example.supabase.co", publishableKey: "test-key" };
const demo = "ws-demo-sweets";

describe("the read-only demo workspace", () => {
  async function host(demoProject?: string) {
    const lite = new PGlite();
    await applyMigrations(lite);
    const db = pgliteClient(lite);
    await db.query("insert into projects(id, name) values ($1, 'ajantasweets.com'), ('ws-private-shop', 'private.example')", [demo]);
    await db.query("insert into scout_workspaces(project_id, source_link, language, goal) values ($1, 'https://ajantasweets.com', 'hi-IN', 'Diwali gifting')", [demo]);
    const app = await buildApp({
      auth, accounts: new Accounts(db), rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture),
      captures: new MemoryCaptures(), storeKind: "memory", demoProject,
    });
    return { app, close: async () => { await app.close(); await lite.close(); } };
  }
  const as = (project: string) => ({ "x-scout-project": project });

  it("lets signed-out visitors read the demo, never change it, and keeps every other workspace private", async () => {
    const h = await host(demo);
    try {
      const session = (await h.app.inject({ url: "/v1/auth/session" })).json();
      expect(session).toMatchObject({ enabled: true, signedIn: false, demo: { projectId: demo, name: "ajantasweets.com", language: "hi-IN" } });
      expect(JSON.stringify(session)).not.toMatch(/user|email|owner/i);
      expect((await h.app.inject({ url: "/v1/investigations", headers: as(demo) })).statusCode).toBe(200);
      const write = await h.app.inject({ method: "POST", url: "/v1/investigations", headers: { ...as(demo), origin: auth.origin }, payload: { text: "find ads", idempotencyKey: "demo-write-1" } });
      expect(write.statusCode).toBe(403);
      expect(write.json().error.message).toMatch(/read-only demo/);
      expect((await h.app.inject({ url: "/v1/investigations", headers: as("ws-private-shop") })).statusCode).toBe(401);
    } finally { await h.close(); }
  });

  it("offers no demo unless one is configured", async () => {
    const h = await host();
    try {
      expect((await h.app.inject({ url: "/v1/auth/session" })).json()).toEqual({ enabled: true, signedIn: false });
      expect((await h.app.inject({ url: "/v1/investigations", headers: as(demo) })).statusCode).toBe(401);
    } finally { await h.close(); }
  });

  it("accepts only a workspace id as the demo setting", () => {
    expect(loadConfig({ SCOUT_DEMO_PROJECT: demo }).SCOUT_DEMO_PROJECT).toBe(demo);
    expect(() => loadConfig({ SCOUT_DEMO_PROJECT: "bad id; drop" })).toThrow();
  });
});
