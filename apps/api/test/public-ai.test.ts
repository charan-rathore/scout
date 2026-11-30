import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { describe, expect, it } from "vitest";
import { Accounts } from "../src/accounts.js";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { createAi, createLimits, type SarvamLike } from "../src/ai/index.js";
import { loadConfig } from "../src/config.js";
import { applyMigrations } from "../src/migrations.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const auth = { origin: "https://scout.local.test", supabaseUrl: "https://example.supabase.co", publishableKey: "test-key" };
const sdk: SarvamLike = {
  speechToText: { async transcribe() { return { transcript: "hello", language_code: "en-IN" }; } },
  textToSpeech: { async convert() { return { audios: [Buffer.from("MP3").toString("base64")] }; } },
  chat: { async completions() { return { choices: [{ message: { content: "{}" } }] }; } },
};

describe("the hosted AI gateway with Google sign-in on", () => {
  async function host(deps: { publicAi?: boolean; limits?: boolean }) {
    const lite = new PGlite();
    await applyMigrations(lite);
    const app = await buildApp({
      auth, accounts: new Accounts(pgliteClient(lite)), rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture),
      captures: new MemoryCaptures(), storeKind: "memory", ai: createAi({ sarvam: sdk }),
      aiLimits: deps.limits === false ? undefined : createLimits({ perIpPerMinute: 2, dailyCalls: 100 }), publicAi: deps.publicAi,
    });
    return { app, close: async () => { await app.close(); await lite.close(); } };
  }
  const speak = (app: Awaited<ReturnType<typeof host>>["app"]) => app.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "namaste", lang: "hi-IN" } });

  it("rejects signed-out callers by default", async () => {
    const h = await host({});
    try {
      expect((await speak(h.app)).statusCode).toBe(401);
      expect((await h.app.inject({ url: "/v1/ai/capabilities" })).statusCode).toBe(401);
    } finally { await h.close(); }
  });

  it("lets signed-out callers use only /v1/ai/*, and still applies the limits", async () => {
    const h = await host({ publicAi: true });
    try {
      const caps = await h.app.inject({ url: "/v1/ai/capabilities" });
      expect(caps.statusCode).toBe(200);
      expect(caps.json().speak).not.toBe("off");
      expect((await speak(h.app)).statusCode).toBe(200);
      expect((await speak(h.app)).statusCode).toBe(200);
      expect((await speak(h.app)).statusCode).toBe(429);
      for (const url of ["/v1/investigations", "/v1/business/profile", "/v1/onboarding/call"]) {
        expect((await h.app.inject({ url })).statusCode, url).toBe(401);
      }
    } finally { await h.close(); }
  });

  it("stays closed when the public switch is on but no limits are configured", async () => {
    const h = await host({ publicAi: true, limits: false });
    try {
      expect((await speak(h.app)).statusCode).toBe(401);
    } finally { await h.close(); }
  });

  it("refuses to start with AI_GATEWAY_PUBLIC=on and no limits", () => {
    expect(() => loadConfig({ AI_GATEWAY_PUBLIC: "on" })).toThrow(/AI_GATEWAY_LIMITS/);
    expect(loadConfig({ AI_GATEWAY_PUBLIC: "on", AI_GATEWAY_LIMITS: "on" }).AI_GATEWAY_PUBLIC).toBe("on");
    expect(loadConfig({}).AI_GATEWAY_PUBLIC).toBe("off");
  });
});
