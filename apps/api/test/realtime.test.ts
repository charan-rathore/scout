import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { BusinessProfile } from "@scout/contracts";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { MemoryProfiles } from "../src/profiles.js";
import { mintRealtimeSecret, realtimeInstructions, realtimeSession, REALTIME, type RealtimeContext } from "../src/ai/realtime.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "biz-a" };
const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", ...over });

describe("the live Talk to Scout session (VOICE-RT)", () => {
  const ajanta: RealtimeContext = { lang: "hi-IN", business: { name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], city: "Bareilly" } };

  it("knows the owner's shop, starts in their language and mirrors whatever they speak", () => {
    const text = realtimeInstructions(ajanta);
    expect(text).toContain("Ajanta Sweets, a sweet shop in Bareilly");
    expect(text).toContain("kaju katli");
    expect(text).toMatch(/natural Indian accent/);
    expect(text).toMatch(/Always answer in the language of the owner's last sentence/);
    expect(text).toMatch(/If they spoke English, your whole reply is in plain Indian English/);
    expect(text).toMatch(/Only when you cannot tell, use Hindi/);
    expect(realtimeInstructions({ lang: "en-IN" })).toMatch(/Only when you cannot tell, use English/);
  });

  it("starts research itself instead of asking for a yes, and only offers changes when a research is open", () => {
    const fresh = realtimeSession(ajanta);
    expect(fresh.tools.map((t) => t.name)).toEqual(["start_research", "change_research", "end_conversation"]);
    expect(fresh.instructions).toMatch(/call start_research right away/);
    expect(fresh.instructions).toMatch(/recorded_sample_data, also say it is sample data/);
    expect(fresh.instructions).not.toMatch(/research is open on screen/);
    expect(realtimeSession({ ...ajanta, research: { title: "Sweet shop ads and Diwali gifting" } }).instructions).toContain('"Sweet shop ads and Diwali gifting"');
  });

  it("is one speech-to-speech call: semantic turn-taking, interruptible, Devanagari captions", () => {
    const s = realtimeSession(ajanta);
    expect(s.model).toBe("gpt-realtime-2.1");
    expect(s.audio.input.turn_detection).toMatchObject({ type: "semantic_vad", create_response: true, interrupt_response: true });
    expect(s.audio.input.transcription.prompt).toMatch(/Hindi words in Devanagari and English words in English letters/);
    expect(s.audio.output.voice).toBe(REALTIME.voice);
  });

  it("mints a short-lived key with the session and never returns the server key", async () => {
    let sent: { url: string; auth: string; body: { expires_after: { seconds: number }; session: { model: string } } } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      sent = { url, auth: (init.headers as Record<string, string>).Authorization ?? "", body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ value: "ek_test", expires_at: 1900000000 }), { status: 200 });
    }) as unknown as typeof fetch;
    const s = await mintRealtimeSecret("sk-server", ajanta, fakeFetch);
    expect(s).toEqual({ clientSecret: "ek_test", expiresAt: 1900000000, model: "gpt-realtime-2.1" });
    expect(sent?.url).toBe("https://api.openai.com/v1/realtime/client_secrets");
    expect(sent?.auth).toBe("Bearer sk-server");
    expect(sent?.body.expires_after.seconds).toBe(REALTIME.secretTtlSeconds);
    expect(sent?.body.session.model).toBe("gpt-realtime-2.1");
    const failing = (async () => new Response(JSON.stringify({ error: { message: "bad key" } }), { status: 401 })) as unknown as typeof fetch;
    await expect(mintRealtimeSecret("sk-bad", ajanta, failing)).rejects.toThrow(/401.*bad key/);
  });

  it("POST /v1/ai/realtime briefs the call with the workspace's own profile and what is on screen", async () => {
    const profiles = new MemoryProfiles();
    await profiles.put(BusinessProfile.parse({ id: "bp_1", projectId: "biz-a", name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], location: { city: "Bareilly" }, createdAt: "2026-12-13T01:00:00Z", updatedAt: "2026-12-13T01:00:00Z" }));
    const seen: RealtimeContext[] = [];
    const app = await make({ profiles, realtime: async (c) => { seen.push(c); return { clientSecret: "ek_1", expiresAt: 1, model: "gpt-realtime-2.1" }; } });
    const res = await app.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: { lang: "en-IN", research: { title: "Sweet shop ads" } } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ clientSecret: "ek_1", expiresAt: 1, model: "gpt-realtime-2.1" });
    expect(seen[0]).toEqual({ lang: "en-IN", business: { name: "Ajanta Sweets", category: "sweet shop", offerings: ["kaju katli"], city: "Bareilly" }, research: { title: "Sweet shop ads" } });
    expect((await app.inject({ method: "GET", url: "/v1/ai/capabilities", headers: A })).json().realtime).toBe("on");
  });

  it("says live voice is off when the server has no OpenAI key, and when OpenAI refuses", async () => {
    const off = await make();
    const res = await off.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: {} });
    expect(res.statusCode).toBe(503);
    expect((await off.inject({ method: "GET", url: "/v1/ai/capabilities", headers: A })).json().realtime).toBe("off");
    const refused = await make({ realtime: async () => { throw new Error("OpenAI realtime session failed (500)"); } });
    const r2 = await refused.inject({ method: "POST", url: "/v1/ai/realtime", headers: A, payload: { lang: "hi-IN" } });
    expect(r2.statusCode).toBe(503);
    expect(r2.json().error.message).toMatch(/chat with Scout/);
  });
});
