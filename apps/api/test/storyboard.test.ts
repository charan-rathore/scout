import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { MemoryStore, Rewind, coreMigrationSql, pgliteClient } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { Storyboard, type InvestigationView } from "@scout/contracts";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import type { StoryboardInput } from "@scout/creative";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { createLimits, type Ai } from "../src/ai/index.js";
import { MemoryStoryboards, SqlStoryboards } from "../src/storyboards.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "sb-a" };
const B = { "x-scout-project": "sb-b" };
const LINK = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z";

/** An AI that writes a storyboard from what it is shown: one real claim, one invented claim, one real customer quote. */
const fakeAi = (storyboard: (i: StoryboardInput) => unknown): Ai =>
  ({
    intentModel: () => undefined,
    structured: async (task: string, input: unknown) => {
      if (task === "business_profile") return { value: { category: "cafe", customerVoice: [{ theme: "slow service", sentiment: "negative", quotes: [{ text: "The service was very slow" }] }] }, tier: "direct" as const };
      return { value: storyboard(input as StoryboardInput), tier: "direct" as const };
    },
  }) as unknown as Ai;

const shot = (beat: string, claims: unknown[] = []) => ({ beat, seconds: 4, visual: `A ${beat} frame of a busy café`, voiceover: `Line for ${beat}`, claims });
const goodStoryboard = (i: StoryboardInput) => {
  const e = i.research.evidence[0]!;
  return {
    title: "Fix the Sunday wait",
    shots: [
      shot("hook", [{ text: "Customers say service is slow", source: "customer_voice", quote: "The service was very slow" }]),
      shot("problem", [{ text: "An ad in the research", source: "evidence", evidenceId: e.id, quote: e.snippet.slice(0, 24) }, { text: "Made up", source: "evidence", evidenceId: e.id, quote: "free unicorns for every customer" }]),
      shot("product"),
      shot("cta"),
    ],
  };
};

const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), ...over });
type App = Awaited<ReturnType<typeof make>>;

async function investigate(app: App, headers = A, extra: Record<string, unknown> = {}): Promise<InvestigationView> {
  const first = (await app.inject({ method: "POST", url: "/v1/investigations", headers, payload: { text: "find similar sunscreen ads and what customers say about white cast", idempotencyKey: `sb-${Math.random().toString(36).slice(2, 12)}`, ...extra } })).json() as InvestigationView;
  for (let i = 0; i < 100; i++) {
    const v = (await app.inject({ method: "GET", url: `/v1/investigations/${first.investigation.id}`, headers })).json() as InvestigationView;
    if (v.run && v.run.status !== "running") return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("run never finished");
}
const makeProfile = (app: App, headers = A) => app.inject({ method: "POST", url: "/v1/business/profile", headers, payload: { link: LINK } });
const storyboard = (app: App, id: string, body: unknown = {}, headers = A) => app.inject({ method: "POST", url: `/v1/investigations/${id}/storyboard`, headers, payload: body as never });

describe("storyboard API", () => {
  it("writes a labelled keyless replay storyboard with both kinds of verified source", async () => {
    const app = await make({ replayCreativeSample: true });
    const profile = await makeProfile(app);
    expect(profile.statusCode).toBe(201);
    expect(profile.json().customerVoice).toHaveLength(2);
    const v = await investigate(app);
    const optional = `/v1/investigations/${v.investigation.id}/storyboard?optional=1`;
    expect((await app.inject({ url: optional, headers: A })).statusCode).toBe(204);
    expect((await app.inject({ url: optional, headers: B })).statusCode).toBe(404);
    const res = await storyboard(app, v.investigation.id, { revision: v.revision.number });
    expect(res.statusCode).toBe(201);
    const sb = Storyboard.parse(res.json());
    expect(sb.title).toMatch(/^Replay sample/);
    expect(sb.grounding).toEqual({ verified: 2, dropped: 0 });
    expect(sb.shots.flatMap((s) => s.claims).map((c) => c.source)).toEqual(["customer_voice", "evidence"]);
    const saved = await app.inject({ method: "GET", url: `/v1/investigations/${v.investigation.id}/storyboard`, headers: A });
    expect(saved.json().id).toBe(sb.id);
  });

  it("returns the saved storyboard for a requested historical revision", async () => {
    const app = await make({ replayCreativeSample: true });
    await makeProfile(app);
    const view = await investigate(app);
    const id = view.investigation.id;
    const first = await storyboard(app, id, { revision: 1, idea: "First draft" });
    expect(first.statusCode).toBe(201);

    const revised = await app.inject({
      method: "POST", url: `/v1/investigations/${id}/revise`, headers: A,
      payload: { text: "Actually, focus on products below ₹500, but keep the earlier customer research.", baseRevision: 1, idempotencyKey: "storyboard-revision-2" },
    });
    expect(revised.statusCode).toBe(201);
    expect(revised.json().revision.number).toBe(2);

    const url = `/v1/investigations/${id}/storyboard`;
    const get = (query: string, headers = A) => app.inject({ url: `${url}?${query}`, headers });
    expect((await get("revision=2&optional=1")).statusCode).toBe(204);
    const second = await storyboard(app, id, { revision: 2, idea: "Second draft" });
    expect(second.statusCode).toBe(201);
    expect((await get("revision=1")).json()).toMatchObject({ id: first.json().id, revision: 1, idea: "First draft" });
    expect((await get("revision=2")).json()).toMatchObject({ id: second.json().id, revision: 2, idea: "Second draft" });
    expect((await get("revision=0")).statusCode).toBe(400);
    expect((await get("revision=1&optional=1", B)).statusCode).toBe(404);
  });

  it("writes a storyboard from the profile and the research, keeps only claims it can verify, and stores it", async () => {
    const app = await make({ ai: fakeAi(goodStoryboard) });
    await makeProfile(app);
    const v = await investigate(app);
    const res = await storyboard(app, v.investigation.id, { language: "hi-IN", idea: "fix the Sunday wait" });
    expect(res.statusCode).toBe(201);
    const sb = Storyboard.parse(res.json());
    expect(sb).toMatchObject({ investigationId: v.investigation.id, language: "hi-IN", idea: "fix the Sunday wait", title: "Fix the Sunday wait", grounding: { verified: 2, dropped: 1 } });
    expect(sb.shots).toHaveLength(4);
    expect(sb.shots[1]!.claims).toHaveLength(1); // the invented one is gone
    expect(sb.shots[1]!.claims[0]!.evidenceId).toBe(v.evidence[0]!.id);

    const got = await app.inject({ method: "GET", url: `/v1/investigations/${v.investigation.id}/storyboard`, headers: A });
    expect(got.statusCode).toBe(200);
    expect(got.json().id).toBe(sb.id);
  });

  it("writes the reel in the language the owner spoke when the request didn't pick one (a live call sends English words)", async () => {
    const app = await make({ ai: fakeAi(goodStoryboard) });
    await makeProfile(app);
    const spokenHindi = await investigate(app, A, { lang: "hi-IN" });
    expect(spokenHindi.revision.said).toMatchObject({ lang: "hi-IN" });
    expect((await storyboard(app, spokenHindi.investigation.id)).json().language).toBe("hi-IN");
    // picking a language still wins, and an English request with nothing else known stays English
    expect((await storyboard(app, spokenHindi.investigation.id, { language: "en-IN" })).json().language).toBe("en-IN");
    const typedEnglish = await investigate(app);
    expect(typedEnglish.revision.said).toMatchObject({ lang: "en-IN" });
    expect((await storyboard(app, typedEnglish.investigation.id)).json().language).toBe("en-IN");
    // restoring the Hindi revision after an English change (a button: no words) writes the reel in Hindi again
    const id = spokenHindi.investigation.id;
    const english = await app.inject({ method: "POST", url: `/v1/investigations/${id}/revise`, headers: A, payload: { text: "only Indian brands", baseRevision: 1, idempotencyKey: "sb-lang-revise-1", lang: "en-IN" } });
    expect(english.statusCode).toBeLessThan(300);
    expect((await storyboard(app, id, { revision: 2 })).json().language).toBe("en-IN");
    const restored = await app.inject({ method: "POST", url: `/v1/investigations/${id}/restore`, headers: A, payload: { baseRevision: 2, targetRevision: 1, idempotencyKey: "sb-lang-restore-1" } });
    expect(restored.statusCode).toBeLessThan(300);
    const r3 = restored.json() as InvestigationView;
    expect(r3.revision).toMatchObject({ number: 3, parentNumber: 2 });
    expect(r3.revisions.find((r) => r.number === 3)?.restoredFrom).toBe(1);
    expect((await storyboard(app, id, { revision: 3 })).json().language).toBe("hi-IN");
    // an invalid language is refused, not guessed
    expect((await app.inject({ method: "POST", url: "/v1/investigations", headers: A, payload: { text: "sunscreen ads", idempotencyKey: "sb-badlang-1", lang: "fr-FR" } })).statusCode).toBe(400);
  });

  it("asks for a profile first, needs an AI, and does not reach across projects", async () => {
    const app = await make({ ai: fakeAi(goodStoryboard) });
    const v = await investigate(app);
    const noProfile = await storyboard(app, v.investigation.id);
    expect(noProfile.statusCode).toBe(422);
    expect(noProfile.json().error.code).toBe("clarification_needed");

    await makeProfile(app);
    await makeProfile(app, B);
    expect((await storyboard(app, v.investigation.id, {}, B)).statusCode).toBe(404); // B has a profile but not this investigation
    expect((await app.inject({ method: "GET", url: `/v1/investigations/${v.investigation.id}/storyboard`, headers: B })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/v1/investigations/${v.investigation.id}/storyboard`, headers: A })).statusCode).toBe(404); // none written yet

    const keyless = await make();
    await makeProfile(keyless);
    const v2 = await investigate(keyless);
    expect((await storyboard(keyless, v2.investigation.id)).statusCode).toBe(503);
  });

  it("answers 502 when the model returns nothing usable, and validates the request", async () => {
    const app = await make({ ai: fakeAi(() => ({ shots: [] })) });
    await makeProfile(app);
    const v = await investigate(app);
    const bad = await storyboard(app, v.investigation.id);
    expect(bad.statusCode).toBe(502);
    expect(bad.json().error.message).toMatch(/usable/);
    expect((await storyboard(app, v.investigation.id, { language: "fr-FR" })).statusCode).toBe(400);
    expect((await storyboard(app, v.investigation.id, { idea: "x".repeat(500) })).statusCode).toBe(400);
  });

  it("is rate limited per visitor", async () => {
    const app = await make({ ai: fakeAi(goodStoryboard) });
    await makeProfile(app);
    const v = await investigate(app);
    const limited = await make({ ai: fakeAi(goodStoryboard), runLimits: createLimits({ perIpPerMinute: 1, dailyCalls: 100 }) });
    await makeProfile(limited);
    expect((await storyboard(limited, v.investigation.id)).statusCode).toBe(429); // the profile above used the one allowed call
  });
});

describe("storyboard repair through the API", () => {
  it("asks the model a second time about unverified claims and stores the corrected storyboard", async () => {
    const calls: Array<StoryboardInput & { repair?: unknown }> = [];
    const ai = fakeAi((i) => {
      calls.push(i);
      const e = i.research.evidence[0]!;
      const claim = (i as { repair?: unknown }).repair
        ? { text: "An ad in the research", source: "evidence", evidenceId: e.id, quote: e.snippet.slice(0, 24) } // the repair quotes the source
        : { text: "Made up", source: "evidence", evidenceId: e.id, quote: "free unicorns for every customer" };
      return { title: "t", shots: [shot("hook", [claim]), shot("problem"), shot("cta")] };
    });
    const app = await make({ ai });
    await makeProfile(app);
    const v = await investigate(app);
    const res = await storyboard(app, v.investigation.id);
    expect(res.statusCode).toBe(201);
    expect(res.json().grounding).toEqual({ verified: 1, dropped: 0 });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.repair).toBeDefined();
  });
});

describe("SqlStoryboards on real Postgres (PGlite)", () => {
  const sb = (over: Record<string, unknown> = {}) =>
    Storyboard.parse({
      id: "sb_1", projectId: "p1", investigationId: "inv_1", revision: 1, profileId: "bp_1", title: "T", language: "en-IN", idea: "i",
      shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: "v", voiceover: "line", claims: [] })),
      grounding: { verified: 0, dropped: 0 }, createdAt: "2026-11-30T01:00:00Z", ...over,
    });

  it("stores, returns the newest per investigation, and isolates projects", async () => {
    const lite = new PGlite();
    await lite.exec(coreMigrationSql());
    const repo = new SqlStoryboards(pgliteClient(lite as never));
    await repo.put(sb());
    await repo.put(sb({ id: "sb_2", title: "Newer", revision: 2, createdAt: "2026-11-30T02:00:00Z" }));
    await repo.put(sb({ id: "sb_3", projectId: "p2", title: "Elsewhere" }));
    await repo.put(sb({ id: "sb_4", investigationId: "inv_2", title: "Other investigation" }));
    await repo.put(sb({ id: "sb_5", title: "Newer draft for revision 1", createdAt: "2026-11-30T01:30:00Z" }));
    expect((await repo.latest("p1", "inv_1"))!.title).toBe("Newer");
    expect((await repo.latest("p1", "inv_1", 1))?.id).toBe("sb_5");
    expect((await repo.latest("p1", "inv_1", 2))?.id).toBe("sb_2");
    expect(await repo.latest("p1", "inv_1", 3)).toBeNull();
    expect(await repo.latest("p2", "inv_1", 2)).toBeNull();
    expect((await repo.latest("p2", "inv_1"))!.title).toBe("Elsewhere");
    expect((await repo.latest("p1", "inv_2"))!.title).toBe("Other investigation");
    expect(await repo.latest("p3", "inv_1")).toBeNull();
    expect((await lite.query("select relrowsecurity from pg_class where relname = 'storyboards'")).rows).toEqual([{ relrowsecurity: true }]);

    const mem = new MemoryStoryboards();
    await mem.put(sb());
    expect((await mem.latest("p1", "inv_1"))!.id).toBe("sb_1");
    expect(await mem.latest("p1", "inv_9")).toBeNull();
  });
});
