import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import type { FastifyInstance } from "fastify";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { createAi, createLimits, createSqlLimits, extractJson, sarvamProviders, type SarvamLike } from "../src/ai/index.js";

const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const AUDIO = Buffer.alloc(4000, 7);

/** A fake Sarvam SDK that records what it was asked and can be told to fail. */
function fakeSarvam(opts: { fail?: boolean; chat?: string } = {}) {
  const calls: Record<string, unknown[]> = { stt: [], tts: [], chat: [] };
  const sdk: SarvamLike = {
    speechToText: {
      async transcribe(req) {
        calls.stt!.push(req);
        if (opts.fail) throw new Error("out of credits");
        return { transcript: "  500 रुपये से कम  ", language_code: "hi-IN" };
      },
    },
    textToSpeech: {
      async convert(req) {
        calls.tts!.push(req);
        if (opts.fail) throw new Error("out of credits");
        return { audios: [Buffer.from("MP3DATA").toString("base64")] };
      },
    },
    chat: {
      async completions(req) {
        calls.chat!.push(req);
        if (opts.fail) throw new Error("out of credits");
        return { choices: [{ message: { content: opts.chat ?? '```json\n{"operation":"clarify","reason":"unsupported","question":"q","options":[]}\n```' } }] };
      },
    },
  };
  return { sdk, calls };
}

async function app(deps: Partial<Parameters<typeof buildApp>[0]> = {}): Promise<FastifyInstance> {
  return buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", ...deps });
}

/** Make `fetch` call a Fastify instance in-process, as if it were a hosted server. */
function bridge(host: FastifyInstance, hits: string[] = []): typeof fetch {
  return (async (url: string, init: RequestInit = {}) => {
    const path = String(url).replace(/^https?:\/\/[^/]+/, "");
    hits.push(`${init.method ?? "GET"} ${path.split("?")[0]}`);
    const res = await host.inject({ method: (init.method ?? "GET") as "GET" | "POST", url: path, headers: init.headers as Record<string, string>, payload: init.body as Buffer | string | undefined });
    return new Response(res.rawPayload, { status: res.statusCode, headers: res.headers as Record<string, string> });
  }) as typeof fetch;
}

describe("direct Sarvam providers", () => {
  it("transcribes with Saaras v4 in codemix mode, naming the file by its codec", async () => {
    const { sdk, calls } = fakeSarvam();
    const t = await sarvamProviders(sdk).transcribe!(AUDIO, "audio/webm;codecs=opus", "auto");
    expect(t.text).toBe("500 रुपये से कम");
    const req = calls.stt![0] as { file: File; model: string; mode: string; language_code: string };
    expect(req.model).toBe("saaras:v4");
    expect(req.mode).toBe("codemix");
    expect(req.language_code).toBe("unknown");
    expect(req.file.name).toBe("clip.webm");
  });
  it("speaks as Scout in Kavya's birdish voice tuned per language and decodes the audio", async () => {
    const { sdk, calls } = fakeSarvam();
    const s = await sarvamProviders(sdk).speak!("नमस्ते", "hi-IN");
    expect(Buffer.from(s.audio).toString()).toBe("MP3DATA");
    expect(s.mime).toBe("audio/mpeg");
    expect(calls.tts![0]).toMatchObject({
      model: "bulbul:v4-flash",
      speaker: "kavya_hi_conversational",
      language_code: "hi-IN",
      pitch: 0.18,
      pace: 1.08,
      enable_preprocessing: true,
    });

    await sarvamProviders(sdk).speak!("Hello shop owner", "en-IN", "kavya_hi");
    expect(calls.tts![1]).toMatchObject({
      model: "bulbul:v4-flash",
      speaker: "kavya_hi_conversational",
      language_code: "en-IN",
      pitch: 0.14,
      pace: 1.03,
      enable_preprocessing: true,
    });
  });
  it("keeps the adult voice for a reel's narrator", async () => {
    const { sdk, calls } = fakeSarvam();
    await sarvamProviders(sdk).speak!("Diwali sale", "en-IN", "narrator");
    expect(calls.tts![0]).toMatchObject({ model: "bulbul:v3" });
    expect((calls.tts![0] as { speaker?: string }).speaker).toBeUndefined();
  });
  it("supports testing Hinglish, kid, and Bulbul v3 voice presets", async () => {
    const { sdk, calls } = fakeSarvam();
    const s1 = await sarvamProviders(sdk).speak!("Namaste! Offer taiyaar hai.", "hi-IN", "simran_enhi");
    expect(s1.provider).toBe("sarvam:bulbul:v4-flash:simran_enhi_customer");
    expect(calls.tts![0]).toMatchObject({ model: "bulbul:v4-flash", speaker: "simran_enhi_customer", language_code: "hi-IN" });

    const s2 = await sarvamProviders(sdk).speak!("Fresh mithai ready", "en-IN", "v3_simran");
    expect(s2.provider).toBe("sarvam:bulbul:v3:simran");
    expect(calls.tts![1]).toMatchObject({ model: "bulbul:v3", speaker: "simran", language_code: "en-IN" });

    const s3 = await sarvamProviders(sdk).speak!("Namaste", "hi-IN", "ritu_kids");
    expect(s3.provider).toBe("sarvam:bulbul:v4-flash:ritu_hi_kids");
    expect(calls.tts![2]).toMatchObject({ model: "bulbul:v4-flash", speaker: "ritu_hi_kids", language_code: "hi-IN" });

    const s4 = await sarvamProviders(sdk).speak!("Bhaiya rate thoda kam karo", "hi-IN", "ishita_expressive");
    expect(s4.provider).toBe("sarvam:bulbul:v4-flash:ishita_enhi_customer_expressive");
    expect(calls.tts![3]).toMatchObject({ model: "bulbul:v4-flash", speaker: "ishita_enhi_customer_expressive", pace: 1.09, enable_preprocessing: true });
  });
  it("asks Sarvam-105B (conversations) for an operation and parses fenced JSON", async () => {
    const { sdk, calls } = fakeSarvam();
    const proposal = await sarvamProviders(sdk).understand!.propose("find more like this", {});
    expect((proposal as { operation: string }).operation).toBe("clarify");
    expect((calls.chat![0] as { model: string; temperature: number }).model).toBe("sarvam-105b-conversations");
    expect((calls.chat![0] as { temperature: number }).temperature).toBe(0);
  });
  it("extractJson tolerates think blocks and fences, and rejects replies with no object", () => {
    expect(extractJson('<think>hmm {not this}</think>```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => extractJson("no json here")).toThrow();
  });
});

describe("the ladder: own key -> Scout cloud -> off", () => {
  it("uses our own key first", async () => {
    const { sdk } = fakeSarvam();
    const ai = createAi({ sarvam: sdk });
    expect(await ai.capabilities()).toMatchObject({ transcribe: "direct", speak: "direct", understand: "direct", label: "Sarvam" });
    expect((await ai.transcribe(AUDIO, "audio/webm", "hi-IN"))?.tier).toBe("direct");
  });

  it("with no key and no gateway it is off, and the app keeps working on browser speech + rules", async () => {
    const ai = createAi({});
    expect(await ai.capabilities()).toMatchObject({ transcribe: "off", speak: "off", understand: "off" });
    expect(await ai.transcribe(AUDIO, "audio/webm", "auto")).toBeNull();
    expect(ai.intentModel()).toBeUndefined();
    const local = await app({ ai });
    expect((await local.inject({ method: "POST", url: "/v1/ai/transcribe", headers: { "content-type": "audio/webm" }, payload: AUDIO })).statusCode).toBe(503);
    expect((await local.inject({ method: "GET", url: "/v1/health" })).statusCode).toBe(200);
  });

  it("a Docker-style API with no key reaches AI through the hosted gateway", async () => {
    const { sdk, calls } = fakeSarvam({ chat: '{"operation":"clarify","reason":"unsupported","question":"cloud","options":[]}' });
    const hosted = await app({ ai: createAi({ sarvam: sdk }), aiLimits: createLimits({ perIpPerMinute: 50, dailyCalls: 1000 }) });
    const hits: string[] = [];
    const local = await app({ ai: createAi({ gatewayUrl: "http://scout-cloud.test", fetch: bridge(hosted, hits) }) });

    const caps = (await local.inject({ method: "GET", url: "/v1/ai/capabilities" })).json();
    expect(caps).toMatchObject({ transcribe: "gateway", speak: "gateway", understand: "gateway", label: "Scout cloud" });

    const t = (await local.inject({ method: "POST", url: "/v1/ai/transcribe?lang=hi-IN", headers: { "content-type": "audio/webm" }, payload: AUDIO })).json();
    expect(t.text).toBe("500 रुपये से कम");
    expect(t.tier).toBe("gateway");

    const sp = await local.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "हो गया", lang: "hi-IN" } });
    expect(sp.statusCode).toBe(200);
    expect(sp.headers["content-type"]).toBe("audio/mpeg");
    expect(sp.rawPayload.toString()).toBe("MP3DATA");

    const u = (await hosted.inject({ method: "POST", url: "/v1/ai/understand", payload: { text: "x", ctx: {} } })).json();
    expect(u.proposal.question).toBe("cloud");

    expect(hits).toEqual(expect.arrayContaining(["GET /v1/ai/capabilities", "POST /v1/ai/transcribe", "POST /v1/ai/speak"]));
    expect(calls.stt!.length).toBe(1); // the hosted side paid for it once
  });

  it("speaks the same sentence once: repeats come from the cache", async () => {
    const { sdk, calls } = fakeSarvam();
    const hosted = await app({ ai: createAi({ sarvam: sdk }) });
    for (let i = 0; i < 3; i++) await hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "वही वाक्य", lang: "hi-IN" } });
    expect(calls.tts!.length).toBe(1);
  });

  it("falls back to the gateway when our own key fails (out of credits)", async () => {
    const hosted = await app({ ai: createAi({ sarvam: fakeSarvam().sdk }) });
    const ai = createAi({ sarvam: fakeSarvam({ fail: true }).sdk, gatewayUrl: "http://scout-cloud.test", fetch: bridge(hosted) });
    expect((await ai.transcribe(AUDIO, "audio/webm", "hi-IN"))?.tier).toBe("gateway");
  });

  it("when the gateway is down it goes off, and does not retry on every request for 30 s", async () => {
    let clock = 1_000_000;
    let attempts = 0;
    const dead = (async () => {
      attempts++;
      throw new Error("ECONNREFUSED");
    }) as unknown as typeof fetch;
    const ai = createAi({ gatewayUrl: "http://scout-cloud.test", fetch: dead, now: () => clock });
    expect((await ai.capabilities()).transcribe).toBe("off");
    expect(await ai.transcribe(AUDIO, "audio/webm", "auto")).toBeNull();
    expect(await ai.transcribe(AUDIO, "audio/webm", "auto")).toBeNull();
    expect(attempts).toBe(1);
    clock += 31_000;
    await ai.capabilities();
    expect(attempts).toBe(2);
  });
});

describe("gateway limits and input checks", () => {
  it("caps calls per IP, then per day, with a clear message", async () => {
    const { sdk } = fakeSarvam();
    const hosted = await app({ ai: createAi({ sarvam: sdk }), aiLimits: createLimits({ perIpPerMinute: 2, dailyCalls: 1000 }) });
    const call = () => hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ek", lang: "hi-IN" } });
    expect((await call()).statusCode).toBe(200);
    expect((await call()).statusCode).toBe(200);
    const third = await call();
    expect(third.statusCode).toBe(429);
    expect(third.json().error.code).toBe("budget_exceeded");

    const daily = await app({ ai: createAi({ sarvam: sdk }), aiLimits: createLimits({ perIpPerMinute: 99, dailyCalls: 1 }) });
    await daily.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ek", lang: "en-IN" } });
    const over = await daily.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "do", lang: "en-IN" } });
    expect(over.statusCode).toBe(429);
    expect(over.json().error.message).toMatch(/daily/i);
  });

  it("rejects empty audio, oversized audio, and over-long text", async () => {
    const hosted = await app({ ai: createAi({ sarvam: fakeSarvam().sdk }) });
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/transcribe", headers: { "content-type": "audio/webm" }, payload: Buffer.alloc(10) })).statusCode).toBe(400);
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/transcribe", headers: { "content-type": "audio/webm" }, payload: Buffer.alloc(1_600_000, 1) })).statusCode).toBeGreaterThanOrEqual(400);
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "x".repeat(401), lang: "hi-IN" } })).statusCode).toBe(400);
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ok", lang: "fr-FR" } })).statusCode).toBe(400);
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ok", lang: "hi-IN", voice: "unknown_voice" } })).statusCode).toBe(400);
    expect((await hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ok", lang: "hi-IN", voice: "simran_enhi" } })).statusCode).toBe(200);
  });

  it("the shared-secret guard also covers the AI routes", async () => {
    const hosted = await app({ apiKey: "s3cret", ai: createAi({ sarvam: fakeSarvam().sdk }) });
    expect((await hosted.inject({ method: "GET", url: "/v1/ai/capabilities" })).statusCode).toBe(401);
    expect((await hosted.inject({ method: "GET", url: "/v1/ai/capabilities", headers: { authorization: "Bearer s3cret" } })).statusCode).toBe(200);
  });
});

describe("shared limits (what a serverless host needs)", () => {
  async function pg() {
    const { PGlite } = await import("@electric-sql/pglite");
    const { pgliteClient } = await import("@scout/rewind");
    return pgliteClient(new PGlite() as never);
  }

  it("two instances share one count: the per-IP cap holds across them", async () => {
    const db = await pg();
    const a = createSqlLimits(db, { perIpPerMinute: 2, dailyCalls: 1000, now: () => 1_800_000_000_000 });
    const b = createSqlLimits(db, { perIpPerMinute: 2, dailyCalls: 1000, now: () => 1_800_000_000_000 });
    expect((await a.check("1.2.3.4")).ok).toBe(true);
    expect((await b.check("1.2.3.4")).ok).toBe(true);
    const third = await a.check("1.2.3.4");
    expect(third).toMatchObject({ ok: false, reason: "rate" });
    expect((await b.check("5.6.7.8")).ok).toBe(true); // another visitor is unaffected
  });

  it("the daily cap is global across instances and resets the next day", async () => {
    const db = await pg();
    let t = Date.UTC(2026, 10, 30, 10, 0);
    const a = createSqlLimits(db, { perIpPerMinute: 99, dailyCalls: 3, now: () => t });
    const b = createSqlLimits(db, { perIpPerMinute: 99, dailyCalls: 3, now: () => t });
    expect((await a.check("ip1")).ok).toBe(true);
    expect((await b.check("ip2")).ok).toBe(true);
    expect((await a.check("ip3")).ok).toBe(true);
    expect(await b.check("ip4")).toMatchObject({ ok: false, reason: "daily" });
    t += 24 * 3600_000;
    expect((await a.check("ip5")).ok).toBe(true);
  });

  it("stores hashed IPs only, never raw addresses", async () => {
    const db = await pg();
    await createSqlLimits(db, { perIpPerMinute: 5, dailyCalls: 50 }).check("203.0.113.77");
    const rows = (await db.query<{ bucket: string }>("select bucket from ai_usage")).rows.map((r) => r.bucket).join(" ");
    expect(rows).not.toContain("203.0.113.77");
    expect(rows).toMatch(/^d:|m:[a-f0-9]{16}:/m);
  });

  it("turns row level security on for its table so the public API cannot touch it", async () => {
    const db = await pg();
    await createSqlLimits(db, { perIpPerMinute: 5, dailyCalls: 50 }).check("x");
    const r = await db.query<{ relrowsecurity: boolean }>("select relrowsecurity from pg_class where relname = 'ai_usage'");
    expect(r.rows[0]?.relrowsecurity).toBe(true);
  });

  it("falls back to an in-memory cap (not wide open) when the database is down", async () => {
    const dead = { query: async () => { throw new Error("connection refused"); } };
    const l = createSqlLimits(dead, { perIpPerMinute: 2, dailyCalls: 1000 });
    expect((await l.check("a")).ok).toBe(true);
    expect((await l.check("a")).ok).toBe(true);
    expect(await l.check("a")).toMatchObject({ ok: false, reason: "rate" });
  });

  it("the routes enforce it end to end", async () => {
    const db = await pg();
    const { sdk } = fakeSarvam();
    // The limiter counts in per-minute buckets, so a real clock would let three calls straddle a minute boundary and the third would pass.
    const hosted = await app({ ai: createAi({ sarvam: sdk }), aiLimits: createSqlLimits(db, { perIpPerMinute: 2, dailyCalls: 1000, now: () => 1_800_000_000_000 }) });
    const call = () => hosted.inject({ method: "POST", url: "/v1/ai/speak", payload: { text: "ek", lang: "hi-IN" } });
    expect((await call()).statusCode).toBe(200);
    expect((await call()).statusCode).toBe(200);
    expect((await call()).statusCode).toBe(429);
  });
});
