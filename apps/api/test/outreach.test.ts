import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { BusinessProfile, OutreachCall, Pitch, ProspectSearch } from "@scout/contracts";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { buildApp, MemoryCaptures, type AppDeps } from "../src/app.js";
import { keepWebhook, outreachAgentConfig, SCOUT_OUTREACH_PROMPT, updateAgent } from "../src/bolna.js";
import type { OutreachDialer } from "../src/outreach.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));
const A = { "x-scout-project": "out-a" };
const B = { "x-scout-project": "out-b" };
const LINK = "https://www.google.com/maps/place/Masala+%26+Co.+Caf%C3%A9/@12.97,77.64,17z";
const noon = () => new Date("2026-12-06T06:30:00Z"); // 12:00 in India
const night = () => new Date("2026-12-06T18:30:00Z"); // 00:00 in India

const make = (over: Partial<AppDeps> = {}) =>
  buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), ...over });
type App = Awaited<ReturnType<typeof make>>;

async function withProfile(app: App, headers = A, market?: "b2b" | "b2c" | "both") {
  expect((await app.inject({ method: "POST", url: "/v1/business/profile", headers, payload: { link: LINK } })).statusCode).toBe(201);
  if (market) expect((await app.inject({ method: "PUT", url: "/v1/business/profile", headers, payload: { market } })).statusCode).toBe(200);
}
const search = (app: App, headers = A) =>
  app.inject({ method: "POST", url: "/v1/outreach/prospects", headers, payload: { customers: "cafés and bakeries", area: "Indiranagar, Bengaluru", radiusKm: 3 } });

function fakeDialer(over: Partial<OutreachDialer> = {}) {
  const placed: Array<{ to: string; vars: Record<string, string> }> = [];
  const dialer: OutreachDialer = {
    allowed: new Set(["+919800000001"]),
    signingKey: "test-key",
    async call(o) {
      placed.push(o);
      return { executionId: "exec-0001-abcd" };
    },
    async status() {
      return { status: "completed", transcript: "assistant: Namaste! Kya meri baat Kaapi Katte Café se ho rahi hai?\nuser: Haan boliye\nassistant: Main Scout hoon, ek AI assistant...\nuser: Haan, sample bhej dijiye" };
    },
    ...over,
  };
  return { dialer, placed };
}

describe("market: B2C, B2B or both", () => {
  it("pre-selects an answer with reasons, and records the owner's confirmation as theirs", async () => {
    const app = await make();
    await withProfile(app);
    const before = (await app.inject({ method: "GET", url: "/v1/business/market", headers: A })).json();
    expect(before).toMatchObject({ suggestion: { kind: "b2c", by: "rules" }, market: null });
    expect(before.suggestion.reasons[0]).toContain("Cafe");

    const put = BusinessProfile.parse((await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { market: "both" } })).json());
    expect(put.market).toBe("both");
    expect(put.fieldSources.market).toBe("manual");
    expect((await app.inject({ method: "GET", url: "/v1/business/market", headers: A })).json().market).toBe("both");
  });
});

describe("prospect search", () => {
  it("is refused until the owner confirms they sell to businesses", async () => {
    const app = await make();
    await withProfile(app, A, "b2c");
    const res = await search(app);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toMatch(/sell to other businesses/);
  });

  it("finds nearby businesses for a confirmed B2B owner, without the owner's own listing, and reuses the answer", async () => {
    const app = await make();
    await withProfile(app, A, "b2b");
    const res = await search(app);
    expect(res.statusCode).toBe(201);
    const result = ProspectSearch.parse(res.json());
    expect(result.mode).toBe("replay");
    expect(result.origin?.label).toBe("Masala & Co. Café");
    expect(result.prospects.map((p) => p.name)).not.toContain("Masala & Co. Café");
    expect(result.prospects.length).toBeGreaterThan(3);
    expect(result.prospects[0]!.phone).toMatch(/^\+91/);
    const again = await search(app);
    expect(again.headers["x-scout-cache"]).toBe("hit");
    // Another workspace has no profile, so it gets nothing.
    expect((await search(app, B)).statusCode).toBe(404);
  });
});

describe("pitch and calls", () => {
  it("drafts a pitch from the profile", async () => {
    const app = await make();
    await withProfile(app, A, "b2b");
    const pitch = Pitch.parse((await app.inject({ method: "GET", url: "/v1/outreach/pitch?language=en-IN", headers: A })).json());
    expect(pitch).toMatchObject({ callerBusiness: "Masala & Co. Café", language: "en-IN" });
  });

  it("simulates a call without any dialler, labelled simulated", async () => {
    const app = await make();
    await withProfile(app, A, "b2b");
    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
    const res = await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch } });
    expect(res.statusCode).toBe(201);
    const call = OutreachCall.parse(res.json());
    expect(call).toMatchObject({ mode: "simulated", status: "done", prospectId: prospect.id });
    expect(call.outcome).toBeDefined();
  });

  it("saves approved answers on the profile, drafts them into the pitch, and gives the caller the pitch's copy", async () => {
    const { dialer, placed } = fakeDialer();
    const app = await make({ outreach: { dialer, now: noon } });
    await withProfile(app, A, "b2b");
    const salesAnswers = { prices: "Masala chai premix ₹320/kg, minimum 5 kg", faqs: [] };
    const saved = await app.inject({ method: "PUT", url: "/v1/business/profile", headers: A, payload: { salesAnswers } });
    expect(saved.json()).toMatchObject({ salesAnswers, fieldSources: { salesAnswers: "manual" } });
    const pitch = Pitch.parse((await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json());
    expect(pitch.answers).toEqual(salesAnswers);

    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const edited = { ...pitch, answers: { ...salesAnswers, terms: "UPI only" } };
    const res = await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch: edited, mode: "test_call", testNumber: "+919800000001" } });
    expect(res.statusCode).toBe(201);
    expect(placed[0]!.vars.approved_answers).toBe("Prices: Masala chai premix ₹320/kg, minimum 5 kg. Delivery, minimum order and payment: UPI only.");

    // Clearing answers on the pitch before approving sends "None approved." instead of falling back to the profile's saved answers.
    const cleared = { ...pitch, answers: { faqs: [] } };
    const resCleared = await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch: cleared, mode: "test_call", testNumber: "+919800000001" } });
    expect(resCleared.statusCode).toBe(201);
    expect(placed[1]!.vars.approved_answers).toBe("None approved.");
  });

  it("places a real call only to a team test number, by day, and reads the outcome back for that workspace only", async () => {
    const { dialer, placed } = fakeDialer();
    const app = await make({ outreach: { dialer, now: noon } });
    await withProfile(app, A, "b2b");
    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
    const call = (testNumber?: string) => app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch, mode: "test_call", testNumber } });

    // The business's own number, or any number not on the list, is refused.
    expect((await call(prospect.phone)).statusCode).toBe(403);
    expect((await call("+919811111111")).statusCode).toBe(403);
    expect(placed).toHaveLength(0);

    const res = await call("+91 98000 00001");
    expect(res.statusCode).toBe(201);
    const started = OutreachCall.parse(res.json());
    expect(started).toMatchObject({ mode: "test_call", status: "calling" });
    expect(placed[0]).toMatchObject({ to: "+919800000001", vars: { prospect_name: prospect.name, caller_business: "Masala & Co. Café", offer: pitch.offer, approved_answers: "None approved." } });
    expect(placed[0]!.vars.business_brief!.length).toBeGreaterThan(10);

    const done = OutreachCall.parse((await app.inject({ method: "GET", url: `/v1/outreach/calls/${started.id}?prospect=${prospect.id}`, headers: A })).json());
    expect(done).toMatchObject({ status: "done", outcome: "interested" });
    expect(done.transcript[0]).toMatchObject({ speaker: "scout" });
    expect((await app.inject({ method: "GET", url: `/v1/outreach/calls/${started.id}`, headers: B })).statusCode).toBe(404);
  });

  it("tells the screen whether a real test call is possible, counting down the day's calls", async () => {
    const status = async (app: App) => (await app.inject({ method: "GET", url: "/v1/outreach/test-call", headers: A })).json();
    expect(await status(await make({ outreach: { now: noon } }))).toEqual({ ready: false, quietHours: false, callsLeftToday: 0 });
    expect(await status(await make({ outreach: { now: night } }))).toEqual({ ready: false, quietHours: true, callsLeftToday: 0 });
    expect(await status(await make({ outreach: { dialer: fakeDialer().dialer, now: night } }))).toMatchObject({ ready: true, quietHours: true });

    const app = await make({ outreach: { dialer: fakeDialer().dialer, now: noon, testCallsPerDay: 2 } });
    expect(await status(app)).toEqual({ ready: true, quietHours: false, callsLeftToday: 2 });
    await withProfile(app, A, "b2b");
    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
    const call = () => app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch, mode: "test_call", testNumber: "+919800000001" } });
    expect((await call()).statusCode).toBe(201);
    expect(await status(app)).toMatchObject({ callsLeftToday: 1 });
    expect((await call()).statusCode).toBe(201);
    expect((await call()).statusCode).toBe(429);
    expect(await status(app)).toMatchObject({ callsLeftToday: 0 });
    // The allowed numbers are never sent to the browser.
    expect(JSON.stringify(await status(app))).not.toContain("9800000001");
  });

  it("refuses real calls at night and when no dialler is set up", async () => {
    const { dialer } = fakeDialer();
    for (const [deps, status] of [[{ outreach: { dialer, now: night } }, 409], [{}, 503]] as const) {
      const app = await make(deps);
      await withProfile(app, A, "b2b");
      const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
      const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
      const res = await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch, mode: "test_call", testNumber: "+919800000001" } });
      expect(res.statusCode).toBe(status);
    }
  });

  it("reports an unanswered call as no answer", async () => {
    const { dialer } = fakeDialer({ status: async () => ({ status: "no-answer" }) });
    const app = await make({ outreach: { dialer, now: noon } });
    await withProfile(app, A, "b2b");
    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
    const { id } = (await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch, mode: "test_call", testNumber: "+919800000001" } })).json();
    expect((await app.inject({ method: "GET", url: `/v1/outreach/calls/${id}`, headers: A })).json()).toMatchObject({ status: "done", outcome: "no_answer" });
  });

  it("keeps an ended call pending while Bolna finishes the transcript, then gives up after the deadline", async () => {
    let clock = noon().getTime();
    const { dialer } = fakeDialer({ status: async () => ({ status: "call-disconnected" }) });
    const app = await make({ outreach: { dialer, now: () => new Date(clock) } });
    await withProfile(app, A, "b2b");
    const prospect = ProspectSearch.parse((await search(app)).json()).prospects[0]!;
    const pitch = (await app.inject({ method: "GET", url: "/v1/outreach/pitch", headers: A })).json();
    const { id } = (await app.inject({ method: "POST", url: "/v1/outreach/calls", headers: A, payload: { prospect, pitch, mode: "test_call", testNumber: "+919800000001" } })).json();
    const poll = async () => (await app.inject({ method: "GET", url: `/v1/outreach/calls/${id}`, headers: A })).json();

    clock += 60_000;
    expect(await poll()).toMatchObject({ status: "calling" });
    clock += 3.5 * 60_000; // still inside the 4-minute call cap plus a minute
    expect(await poll()).toMatchObject({ status: "calling" });
    clock += 60_000;
    expect(await poll()).toMatchObject({ status: "done", outcome: "no_answer" });
    // A tampered start time breaks the signature.
    const forged = id.replace(/\.([0-9a-z]+)\./, (_: string, t: string) => `.${(parseInt(t, 36) + 600).toString(36)}.`);
    expect((await app.inject({ method: "GET", url: `/v1/outreach/calls/${forged}`, headers: A })).statusCode).toBe(404);
  });
});

describe("the Bolna outreach agent", () => {
  it("asks for the business first, discloses it is an AI, stops at a no, and has no tools", () => {
    const config = outreachAgentConfig();
    expect(config.agent_config.agent_welcome_message).toContain("{{prospect_name}}");
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/AI assistant, calling on behalf of \{\{caller_business\}\}/);
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/not to be called again/);
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/never pretend to be a human/i);
    const task = config.agent_config.tasks[0]!;
    expect("api_tools" in task.tools_config).toBe(false);
    expect(task.task_config).toMatchObject({ call_terminate: 240, hangup_after_silence: 10, number_of_words_for_interruption: 2, noise_cancellation_level: 70, incremental_delay: 400, backchanneling: true });
    expect(task.tools_config.transcriber.endpointing).toBe(900);
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/under four minutes/);
    // It answers questions only from what it was given, and only says a price the owner approved.
    expect(SCOUT_OUTREACH_PROMPT).toContain("{{business_brief}}");
    expect(SCOUT_OUTREACH_PROMPT).toContain("{{approved_answers}}");
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/only if it is written in the approved answers/);
    expect(SCOUT_OUTREACH_PROMPT).toMatch(/team will confirm it/);
  });
});

describe("updating a live Bolna agent", () => {
  it("replaces the whole config with PUT and keeps a webhook the new config doesn't name", async () => {
    const send = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ agent_id: "ag-1", status: "updated" }), { status: 200 }));
    const config = keepWebhook(outreachAgentConfig(), { webhook_url: "https://scout.example/hook" });
    await updateAgent("bn-test", "ag-1", config, send as unknown as typeof fetch);
    const [url, init] = send.mock.calls[0]!;
    expect(String(url)).toBe("https://api.bolna.ai/v2/agent/ag-1");
    expect(init?.method).toBe("PUT");
    const body = JSON.parse(String(init?.body));
    expect(body.agent_config.webhook_url).toBe("https://scout.example/hook");
    expect(body.agent_prompts.task_1.system_prompt).toBe(SCOUT_OUTREACH_PROMPT);
    // A webhook the new config sets wins, and no webhook is invented.
    expect(keepWebhook(outreachAgentConfig({ webhookUrl: "https://new/hook" }), { webhook_url: "https://old/hook" }).agent_config).toMatchObject({ webhook_url: "https://new/hook" });
    expect(keepWebhook(outreachAgentConfig(), { webhook_url: null }).agent_config).not.toHaveProperty("webhook_url");
    const fail = vi.fn(async () => new Response(JSON.stringify({ detail: "bad" }), { status: 422 }));
    await expect(updateAgent("bn-test", "ag-1", config, fail as unknown as typeof fetch)).rejects.toThrow(/422/);
  });
});
