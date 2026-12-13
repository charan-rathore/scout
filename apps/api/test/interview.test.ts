import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { BusinessProfile } from "@scout/contracts";
import { threadSlug } from "@scout/exports";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { SCOUT_INTERVIEW_PROMPT, createWebSession, getExecution, onboardingAgentConfig } from "../src/bolna.js";
import { MemoryCalls, SqlCalls } from "../src/interview-calls.js";
import { REPLAY_TRANSCRIPT, interviewFacts, liveCallProvider, mergeInterview, replayCalls, type CallProvider } from "../src/interview.js";
import { memoryStore } from "../src/shop-memory.js";
import { MemoryProfiles } from "../src/profiles.js";

const fixture = (path: string) => JSON.parse(readFileSync(new URL(`../../../packages/${path}`, import.meta.url), "utf8"));
const A = { "x-scout-project": "project-a" };
const B = { "x-scout-project": "project-b" };
const phone = "+919876543210";
const sample = "https://masalaandco.example/";

async function make(interview: Parameters<typeof buildApp>[0]["interview"] = replayCalls) {
  return buildApp({
    rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
    provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
    onboardingTools: createReplayTools(fixture("onboarding/fixtures/sample-business.json") as OnboardingFixture),
    replayCreativeSample: true, profiles: new MemoryProfiles(), interview,
  });
}
type App = Awaited<ReturnType<typeof make>>;
const profile = (app: App, headers = A) => app.inject({ method: "POST", url: "/v1/business/profile", headers, payload: { link: sample } });
const startPhone = (app: App, payload: Record<string, unknown> = { phone, consent: true }, headers = A) => app.inject({ method: "POST", url: "/v1/onboarding/call/phone", headers, payload });
const status = (app: App, id: string, headers = A) => app.inject({ url: `/v1/onboarding/call/${id}`, headers });

afterEach(() => vi.useRealTimers());

describe("interviewFacts: the owner's story, as shop facts", () => {
  it("labels each story answer and skips what the owner did not say or the model got wrong", () => {
    expect(interviewFacts({ story: { since: "Since 1986", offer: "Diwali box at ₹499" } })).toEqual([
      { kind: "note", text: "How it started: Since 1986", source: "owner", said: "How it started: Since 1986" },
      { kind: "plan", text: "Offer running now: Diwali box at ₹499", source: "owner", said: "Offer running now: Diwali box at ₹499" },
    ]);
    expect(interviewFacts({ offerings: ["x"] })).toEqual([]);
    expect(interviewFacts({ story: "a string" })).toEqual([]);
    expect(interviewFacts(null)).toEqual([]);
  });
});

describe("the Bolna onboarding agent and helpers", () => {
  it("is a 5-minute, tool-free interview that opens with consent and asks for the shop's story", () => {
    const config = onboardingAgentConfig({ webhookUrl: "https://scout.example/v1/onboarding/call/webhook/secret" });
    const task = config.agent_config.tasks[0]!;
    expect(task.task_config.call_terminate).toBe(300);
    expect(task.tools_config).not.toHaveProperty("api_tools");
    // Turn-taking from real calls (docs/voice/voice-calls-v2.md): longer pause before replying, two words to interrupt, shorter replies.
    expect(task.tools_config.transcriber.endpointing).toBe(1100);
    expect(task.task_config).toMatchObject({ number_of_words_for_interruption: 2, noise_cancellation_level: 70, incremental_delay: 400, backchanneling: true, backchanneling_start_delay: 3 });
    expect(task.tools_config.llm_agent.llm_config.max_tokens).toBe(100);
    expect(SCOUT_INTERVIEW_PROMPT).toMatch(/at most two short sentences/);
    expect(config.agent_config.agent_welcome_message).toMatch(/रिकॉर्ड/);
    expect(config.agent_config.webhook_url).toBe("https://scout.example/v1/onboarding/call/webhook/secret");
    expect(onboardingAgentConfig().agent_config).not.toHaveProperty("webhook_url");
    expect(config.agent_prompts.task_1.system_prompt).toBe(SCOUT_INTERVIEW_PROMPT);
    for (const topic of ["price range", "Who usually buys", "compare it with", "languages", "Since when", "makes it different", "come back for", "landmark", "Wait for the caller to finish"]) expect(SCOUT_INTERVIEW_PROMPT).toContain(topic);
  });

  it("reads an execution and opens a browser session against the documented endpoints", async () => {
    const send = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer bn-test");
      if (target.endsWith("/executions/exec-1")) return Response.json({ status: "completed", transcript: "assistant: hi\nuser: hello", error_message: null });
      expect(target).toBe("https://api.bolna.ai/web-call/freeswitch-session");
      expect(JSON.parse(String(init?.body))).toEqual({ agent_id: "agent-1", user_data: { session: "call_x" } });
      return Response.json({ run_id: "exec-1", wss_url: "wss://example.invalid", expires_in: 120 });
    }) as unknown as typeof fetch;
    expect(await getExecution("bn-test", "exec-1", send)).toEqual({ status: "completed", transcript: "assistant: hi\nuser: hello", error: undefined });
    expect(await createWebSession("bn-test", { agentId: "agent-1", session: "call_x" }, send)).toEqual({ run_id: "exec-1", wss_url: "wss://example.invalid", expires_in: 120 });
    await expect(getExecution("bn-test", "missing", (async () => new Response("{}", { status: 404 })) as typeof fetch)).rejects.toThrow(/lookup failed/);
  });
});

describe("merging interview answers into a profile", () => {
  const base = BusinessProfile.parse({
    id: "bp-1", projectId: "project-a", name: "Masala & Co.", offerings: ["Chai"], languages: ["English"], confirmed: true,
    fieldSources: { offerings: "manual", languages: "website" }, createdAt: "2026-11-30T01:00:00Z", updatedAt: "2026-11-30T01:00:00Z",
  });

  it("never overwrites the owner's own edits, marks what it fills as interview, and un-confirms the profile", () => {
    const { profile: merged, applied } = mergeInterview(base, {
      offerings: ["Filter coffee"], languages: ["Hindi", "English"], priceRange: { min: 40, max: 200 }, audience: "Students", surprise: "dropped",
    });
    expect(applied.sort()).toEqual(["audience", "languages", "priceRange"]);
    expect(merged.offerings).toEqual(["Chai"]);
    expect(merged).toMatchObject({ languages: ["Hindi", "English"], priceRange: { min: 40, max: 200, currency: "INR" }, audience: "Students", confirmed: false });
    expect(merged.fieldSources).toMatchObject({ offerings: "manual", languages: "interview", priceRange: "interview", audience: "interview" });
    expect(merged).not.toHaveProperty("surprise");
  });

  it("ignores empty or inconsistent answers and leaves the profile untouched", () => {
    expect(mergeInterview(base, { competitors: [], priceRange: { min: 500, max: 100 } })).toEqual({ profile: base, applied: [] });
    expect(() => mergeInterview(base, { offerings: "not a list" })).toThrow();
  });
});

describe("the interview routes (replay sample)", () => {
  it("asks for a profile and consent first, then fills the profile from a sample call and keeps projects apart", async () => {
    const app = await make();
    try {
      expect((await app.inject({ url: "/v1/onboarding/call", headers: A })).json()).toEqual({ available: true, mode: "replay", remaining: null });
      expect((await startPhone(app)).statusCode).toBe(422);
      expect((await profile(app)).statusCode).toBe(201);
      expect((await startPhone(app, { phone, consent: false })).statusCode).toBe(400);
      expect((await startPhone(app, { phone: "+14155550123", consent: true })).json().error.message).toMatch(/Indian mobile/);

      const started = await startPhone(app);
      expect(started.statusCode).toBe(201);
      const { id } = started.json();
      expect((await app.inject({ url: "/v1/onboarding/call", headers: A })).json().active).toMatchObject({ id, status: "calling" });
      expect((await status(app, id, B)).statusCode).toBe(404);
      const done = (await status(app, id)).json();
      expect(done).toMatchObject({ id, channel: "phone", status: "done", error: null });
      expect(done.applied.sort()).toEqual(["audience", "competitors", "languages", "offerings", "priceRange"]);
      const saved = (await app.inject({ url: "/v1/business/profile", headers: A })).json();
      expect(saved).toMatchObject({ priceRange: { min: 40, max: 200 }, confirmed: false });
      expect(saved.fieldSources).toMatchObject({ offerings: "interview", competitors: "interview" });
      expect(saved.fieldSources.name).not.toBe("interview");
      expect(saved.sources).toContainEqual(expect.objectContaining({ kind: "interview", provider: "bolna", callId: id, mode: "replay" }));
      expect((await app.inject({ url: "/v1/onboarding/call", headers: A })).json().remaining).toBeNull();
    } finally {
      await app.close();
    }
  });

  it("preserves interview pricing, provenance and completion when the owner adds Maps reviews", async () => {
    const app = await make({ ...replayCalls, limits: { perProjectPerDay: 1, perDay: 2 } });
    try {
      const initial = BusinessProfile.parse((await profile(app)).json());
      const { id } = (await startPhone(app)).json();
      expect((await status(app, id)).json().status).toBe("done");
      await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { name: "Owner's café", offerings: [], tone: "Warm" } });
      const before = BusinessProfile.parse((await app.inject({ url: "/v1/business/profile", headers: A })).json());
      const url = `/v1/business/profile/${initial.id}/maps`;
      const payload = { link: "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/" };
      expect((await app.inject({ method: "POST", url, headers: B, payload })).statusCode).toBe(404);
      expect((await app.inject({ method: "POST", url, headers: A, payload: { link: "https://example.com/" } })).statusCode).toBe(400);
      const res = await app.inject({ method: "POST", url, headers: A, payload });
      expect(res.statusCode).toBe(200);
      const enriched = BusinessProfile.parse(res.json());
      expect(enriched).toMatchObject({
        id: initial.id, createdAt: initial.createdAt, name: "Owner's café", offerings: [], tone: "Warm",
        priceRange: { min: 40, max: 200, currency: "INR" }, rating: { count: 1280 }, confirmed: false,
        fieldSources: { name: "manual", offerings: "manual", tone: "manual", priceRange: "interview", audience: "interview" },
      });
      expect(enriched.sources.filter(({ kind }) => kind === "interview")).toEqual(before.sources.filter(({ kind }) => kind === "interview"));
      expect(enriched.sources).toContainEqual(expect.objectContaining({ kind: "interview", callId: id }));
      expect((await app.inject({ url: "/v1/business/profile", headers: A })).json()).toEqual(enriched);
      expect((await startPhone(app)).statusCode).toBe(429);
      expect((await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { confirmed: true } })).json().confirmed).toBe(true);
      const replacement = BusinessProfile.parse((await profile(app)).json());
      expect(replacement.id).not.toBe(initial.id);
      expect(replacement.sources.some(({ kind }) => kind === "interview")).toBe(false);
      expect(replacement.priceRange).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it("enforces the per-workspace and daily limits", async () => {
    const app = await make({ ...replayCalls, limits: { perProjectPerDay: 1, perDay: 2 } });
    try {
      await profile(app);
      await profile(app, B);
      expect((await startPhone(app)).statusCode).toBe(201);
      expect((await startPhone(app)).statusCode).toBe(429);
      expect((await startPhone(app, undefined, B)).statusCode).toBe(201);
      await app.inject({ method: "POST", url: "/v1/business/profile", headers: { "x-scout-project": "project-c" }, payload: { link: sample } });
      expect((await startPhone(app, undefined, { "x-scout-project": "project-c" })).json().error.message).toMatch(/all of today/);
    } finally {
      await app.close();
    }
  });

  it("allows more than two calls in a workspace when only the shared cap applies", async () => {
    const app = await make({ ...replayCalls, limits: { perProjectPerDay: 0, perDay: 3 } });
    try {
      await profile(app);
      expect((await startPhone(app)).statusCode).toBe(201);
      expect((await startPhone(app)).statusCode).toBe(201);
      expect((await startPhone(app)).statusCode).toBe(201);
      expect((await startPhone(app)).json().error.message).toMatch(/all of today/);
    } finally {
      await app.close();
    }
  });

  it("places any number of calls when both limits are 0", async () => {
    const app = await make({ ...replayCalls, limits: { perProjectPerDay: 0, perDay: 0 } });
    try {
      await profile(app);
      for (let i = 0; i < 5; i += 1) expect((await startPhone(app)).statusCode).toBe(201);
    } finally {
      await app.close();
    }
  });

  it("says the interview is unavailable when no provider is configured", async () => {
    const app = await make({});
    try {
      expect((await app.inject({ url: "/v1/onboarding/call", headers: A })).json()).toEqual({ available: false, mode: null, remaining: null });
      expect((await startPhone(app)).statusCode).toBe(503);
    } finally {
      await app.close();
    }
  });
});

describe("a live provider", () => {
  const calls: string[] = [];
  let sessionBody: Record<string, unknown> = { wss_url: "wss://example.invalid" };
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    const target = String(url);
    calls.push(`${init?.method ?? "GET"} ${new URL(target).pathname}`);
    if (target.endsWith("/call")) return Response.json({ execution_id: "exec-1", status: "queued" });
    if (target.endsWith("/web-call/freeswitch-session")) return Response.json(sessionBody);
    return Response.json({ status: "completed", transcript: REPLAY_TRANSCRIPT });
  }) as typeof fetch;
  const provider: CallProvider = liveCallProvider({ apiKey: "bn-test", agentId: "agent-1" }, send);
  const interview = { provider, model: replayCalls.model, webhookSecret: "a-long-enough-webhook-secret" };

  it("places the call with the call id as the session, refuses quiet hours, and reads the result when polled", async () => {
    const app = await make(interview);
    try {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-30T06:00:00Z"));
      await profile(app);
      vi.setSystemTime(new Date("2026-11-30T21:30:00Z")); // 03:00 in India
      expect((await startPhone(app)).statusCode).toBe(409);
      expect(calls).toEqual([]);
      vi.setSystemTime(new Date("2026-12-01T06:30:00Z")); // noon in India
      const { id } = (await startPhone(app)).json();
      expect(calls).toEqual(["POST /call"]);
      expect((await status(app, id)).json()).toMatchObject({ status: "done" });
      expect(calls).toEqual(["POST /call", "GET /executions/exec-1"]);
      expect((await status(app, id)).json().status).toBe("done");
      expect(calls).toHaveLength(2);
    } finally {
      await app.close();
    }
  });

  it("lets a browser call finish through the webhook, and rejects a wrong secret", async () => {
    const app = await make(interview);
    try {
      await profile(app);
      expect((await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: A, payload: { consent: false } })).statusCode).toBe(400);
      const { id } = (await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: A, payload: { consent: true } })).json();
      expect((await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: B })).statusCode).toBe(404);
      const session = await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: A });
      expect(session.json()).toEqual({ wss_url: "wss://example.invalid" });
      expect((await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: A })).statusCode).toBe(200);
      const hook = (secret: string, payload: unknown) => app.inject({ method: "POST", url: `/v1/onboarding/call/webhook/${secret}`, payload: payload as object });
      const finished = { id: "exec-9", status: "completed", transcript: REPLAY_TRANSCRIPT, context_details: { session: id } };
      expect((await hook("wrong-secret-of-the-same-size", finished)).statusCode).toBe(404);
      expect((await status(app, id)).json().status).toBe("calling");
      expect((await hook("a-long-enough-webhook-secret", { ...finished, status: "in-progress" })).statusCode).toBe(200);
      expect((await status(app, id)).json().status).toBe("calling");
      expect((await hook("a-long-enough-webhook-secret", finished)).statusCode).toBe(200);
      expect((await status(app, id)).json()).toMatchObject({ channel: "web", status: "done" });
    } finally {
      await app.close();
    }
  });

  it("keeps the owner's story from a live call as shop facts the storyboard reads, and says so", async () => {
    const store = memoryStore();
    const story = { since: "Started in 1986 by my father, Ramesh ji", special: "Every laddoo is fried in pure desi ghee, never refined oil", signature: "Kesar kaju katli", landmark: "Next to the Civil Lines clock tower" };
    const model = { async extract() { return { ...(await replayCalls.model.extract(REPLAY_TRANSCRIPT) as Record<string, unknown>), story }; } };
    const app = await buildApp({
      rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory",
      provider: new ReplayProvider(fixture("research/fixtures/synthetic-sunscreen.json") as ReplayFixture),
      onboardingTools: createReplayTools(fixture("onboarding/fixtures/sample-business.json") as OnboardingFixture),
      replayCreativeSample: true, profiles: new MemoryProfiles(), interview: { ...interview, model }, memory: async () => store,
    });
    try {
      await profile(app);
      const { id } = (await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: A, payload: { consent: true } })).json();
      const finished = { id: "exec-9", status: "completed", transcript: REPLAY_TRANSCRIPT, context_details: { session: id } };
      expect((await app.inject({ method: "POST", url: "/v1/onboarding/call/webhook/a-long-enough-webhook-secret", payload: finished })).statusCode).toBe(200);
      expect((await status(app, id)).json().applied).toContain("story");
      const facts = await store.list("project-a");
      expect(facts.map((f) => [f.kind, f.text])).toEqual(expect.arrayContaining([
        ["note", "How it started: Started in 1986 by my father, Ramesh ji"],
        ["note", "What makes it different: Every laddoo is fried in pure desi ghee, never refined oil"],
        ["product", "What customers come back for: Kesar kaju katli"],
        ["note", "Landmark near the shop: Next to the Civil Lines clock tower"],
      ]));
      expect(facts.every((f) => f.source === "owner")).toBe(true);

      // forgetting one story fact takes its line off the call's page too
      const typed = (await app.inject({ method: "POST", url: "/v1/memory", headers: A, payload: { kind: "note", text: "Family run for three generations", source: "owner" } })).json();
      const landmark = facts.find((f) => f.text.startsWith("Landmark near the shop"))!;
      const pages = async () => JSON.stringify((await app.inject({ method: "GET", url: "/v1/memory/pages", headers: A })).json());
      expect(await pages()).toContain("Kesar kaju katli");
      expect(await pages()).toContain("Civil Lines clock tower");
      expect((await app.inject({ method: "DELETE", url: `/v1/memory/${landmark.id}`, headers: A })).statusCode).toBe(204);
      expect(await pages()).not.toContain("Civil Lines clock tower");

      // forgetting the call forgets the rest of what it taught, and nothing typed in by hand
      const forgot = await app.inject({ method: "DELETE", url: `/v1/memory/pages/${threadSlug({ type: "call", id })}`, headers: A });
      expect(forgot.statusCode).toBe(200);
      expect((await store.list("project-a")).map((f) => f.id)).toEqual([typed.id]);
      expect(await pages()).not.toContain("Kesar kaju katli");
    } finally {
      await app.close();
    }
  });

  it("finds a browser call by the run id in its session and reads the result by polling", async () => {
    sessionBody = { run_id: "exec-7", wss_url: "wss://example.invalid" };
    const app = await make(interview);
    try {
      await profile(app);
      const { id } = (await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: A, payload: { consent: true } })).json();
      expect((await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: A })).json().run_id).toBe("exec-7");
      expect((await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: A })).statusCode).toBe(409);
      expect((await status(app, id)).json()).toMatchObject({ channel: "web", status: "done" });
      expect(calls.at(-1)).toBe("GET /executions/exec-7");
    } finally {
      sessionBody = { wss_url: "wss://example.invalid" };
      await app.close();
    }
  });

  it("waits for the transcript after a disconnect, whether the status arrives by polling or webhook", async () => {
    const pending: CallProvider = {
      ...provider,
      startWeb: async () => ({ session: { run_id: "waiting" }, executionId: "waiting" }),
      execution: async () => ({ status: "call-disconnected" }),
    };
    const app = await make({ ...interview, provider: pending });
    try {
      await profile(app);
      const { id } = (await app.inject({ method: "POST", url: "/v1/onboarding/call/web", headers: A, payload: { consent: true } })).json();
      await app.inject({ method: "POST", url: `/v1/onboarding/call/${id}/session`, headers: A });
      const hook = (payload: object) => app.inject({ method: "POST", url: "/v1/onboarding/call/webhook/a-long-enough-webhook-secret", payload });
      await hook({ id: "waiting", status: "call-disconnected" });
      expect((await status(app, id)).json()).toMatchObject({ status: "processing", error: null });
      await hook({ id: "waiting", status: "completed", transcript: REPLAY_TRANSCRIPT });
      expect((await status(app, id)).json()).toMatchObject({ status: "done", error: null, applied: expect.arrayContaining(["offerings"]) });
    } finally {
      await app.close();
    }
  });

  it("recovers the latest falsely failed call when Bolna has finalized its answers", async () => {
    const calls = new MemoryCalls();
    const app = await make({
      ...interview, calls,
      provider: { ...provider, execution: async () => ({ status: "completed", transcript: REPLAY_TRANSCRIPT }) },
    });
    try {
      await profile(app);
      const record = await calls.create(A["x-scout-project"], "web");
      await calls.setExecution(record.id, "finalized");
      await calls.finish(record.id, "failed", [], "The call wasn’t answered or ended early. You can try again.");
      const info = () => app.inject({ url: "/v1/onboarding/call", headers: A });
      expect((await info()).json().recovered).toMatchObject({ id: record.id, status: "done", error: null });
      expect((await app.inject({ url: "/v1/business/profile", headers: A })).json().fieldSources.offerings).toBe("interview");
      expect((await info()).json()).not.toHaveProperty("recovered");
    } finally {
      await app.close();
    }
  });

  it("fails a call that was not answered or where the owner said nothing", async () => {
    const quiet = (async (url: string | URL | Request) => String(url).endsWith("/call") ? Response.json({ execution_id: "e", status: "queued" })
      : Response.json({ status: quiet.next, transcript: "assistant: Namaste\n" })) as typeof fetch & { next: string };
    quiet.next = "no-answer";
    const app = await make({ ...interview, provider: liveCallProvider({ apiKey: "k", agentId: "a" }, quiet) });
    try {
      await profile(app);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-11-30T06:30:00Z"));
      const first = (await startPhone(app)).json().id;
      expect((await status(app, first)).json()).toMatchObject({ status: "failed", error: expect.stringMatching(/wasn’t answered/) });
      quiet.next = "completed";
      const second = (await startPhone(app)).json().id;
      expect((await status(app, second)).json()).toMatchObject({ status: "failed", error: expect.stringMatching(/didn’t hear enough/) });
      expect((await app.inject({ url: "/v1/business/profile", headers: A })).json().fieldSources.offerings).not.toBe("interview");
    } finally {
      await app.close();
    }
  });
});

describe("call records in SQL", () => {
  it("lets exactly one request process a finished call and counts the day's calls", async () => {
    const lite = new PGlite();
    try {
      const db = pgliteClient(lite as never);
      await db.query("create table projects (id text primary key, name text)");
      await db.query("insert into projects values ('project-a', 'a'), ('project-b', 'b')");
      const calls = new SqlCalls(db);
      const call = await calls.create("project-a", "phone");
      await calls.create("project-b", "web");
      expect(await calls.get("project-b", call.id)).toBeNull();
      await calls.setExecution(call.id, "exec-1");
      expect((await calls.byExecution("exec-1"))?.id).toBe(call.id);
      expect(await calls.claim(call.id)).toBe(true);
      expect(await calls.claim(call.id)).toBe(false);
      await db.query("update onboarding_calls set updated_at = now() - interval '2 minutes'");
      expect(await calls.claim(call.id)).toBe(true);
      await calls.finish(call.id, "done", ["audience"]);
      expect(await calls.claim(call.id)).toBe(false);
      expect(await calls.get("project-a", call.id)).toMatchObject({ status: "done", applied: ["audience"], executionId: "exec-1" });
      expect([await calls.countToday("project-a"), await calls.countToday()]).toEqual([1, 2]);
      expect(await new MemoryCalls().countToday()).toBe(0);
    } finally {
      await lite.close();
    }
  });
});
