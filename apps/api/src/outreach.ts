import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  OutreachCall,
  OutreachCallInput,
  OutreachLanguage,
  Pitch,
  ProspectSearch,
  ProspectSearchInput,
  type ApiError,
  type BusinessProfile,
} from "@scout/contracts";
import {
  ToolError,
  answersBrief,
  businessBrief,
  draftPitch,
  e164,
  findProspects,
  locateBusiness,
  outcomeFromTurns,
  outcomeSummary,
  simulateCall,
  suggestMarket,
  transcriptTurns,
  type OnboardingTools,
} from "@scout/onboarding";
import { getExecution, isQuietHours, placeAgentCall } from "./bolna.js";
import type { ProfileRepo } from "./profiles.js";

type Code = ApiError["error"]["code"];

/** Places a real call with the outreach agent. Only ever to a number on `allowed` (the team's own phones). */
export interface OutreachDialer {
  allowed: ReadonlySet<string>;
  /** Signs call ids so one workspace cannot read another's call. A server-only secret. */
  signingKey: string;
  call(o: { to: string; vars: Record<string, string> }): Promise<{ executionId: string }>;
  status(executionId: string): Promise<{ status: string; transcript?: string; error?: string }>;
}

/** The live dialer: Bolna's outreach agent, limited to the team's test numbers. */
export function bolnaDialer(o: { apiKey: string; agentId: string; from?: string; testNumbers: string; fetchImpl?: typeof fetch }): OutreachDialer {
  const allowed = new Set(o.testNumbers.split(",").map((n) => e164(n.trim())).filter((n): n is string => !!n));
  return {
    allowed,
    signingKey: `outreach:${o.apiKey}`,
    async call({ to, vars }) {
      const r = await placeAgentCall(o.apiKey, { agentId: o.agentId, to, from: o.from, userData: vars }, o.fetchImpl);
      return { executionId: r.execution_id };
    },
    status: (executionId) => getExecution(o.apiKey, executionId, o.fetchImpl),
  };
}

/** GET /v1/outreach/test-call. */
export interface TestCallStatus {
  /** A Bolna outreach agent and at least one team test number are set up (and sign-in is on). */
  ready: boolean;
  /** 22:00 to 08:00 India time: no calls. */
  quietHours: boolean;
  callsLeftToday: number;
}

interface Opts {
  project: (req: FastifyRequest) => string;
  /** Per-visitor limit: a search makes paid calls. */
  enterRun: (req: FastifyRequest) => Promise<void>;
  tools?: OnboardingTools;
  profiles: ProfileRepo;
  dialer?: OutreachDialer;
  /** Real test calls per server per day. */
  testCallsPerDay?: number;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
  now?: () => Date;
}

/** Bolna's call states (docs: executions). Anything else is still in progress. */
const ANSWERED = new Set(["completed", "call-disconnected"]);
const UNANSWERED = new Set(["no-answer", "busy"]);
const FAILED = new Set(["failed", "error", "canceled", "cancelled", "balance-low", "stopped"]);
/** Bolna can report a call as ended before its transcript is ready (docs/voice/phone.md). Like the onboarding call, wait up to a minute past the 4-minute call cap. */
const TRANSCRIPT_DEADLINE_MS = 5 * 60_000;

export async function registerOutreachRoutes(app: FastifyInstance, o: Opts) {
  const now = o.now ?? (() => new Date());
  const searches = new Map<string, { at: number; result: ProspectSearch }>();
  const dialled: number[] = [];
  /** Real test calls left on this server in the last 24 hours. */
  const callsLeft = () => {
    const day = now().getTime() - 24 * 3600_000;
    while (dialled.length && dialled[0]! < day) dialled.shift();
    return Math.max(0, (o.testCallsPerDay ?? 20) - dialled.length);
  };

  async function profileOf(req: FastifyRequest): Promise<BusinessProfile> {
    const p = await o.profiles.latest(o.project(req));
    if (!p) return o.fail(404, "not_found", "Set up your business profile first.");
    return p;
  }
  const suggestionOf = (p: BusinessProfile) =>
    p.marketSuggestion ?? suggestMarket({ category: p.category, summary: p.summary, offerings: p.offerings, audience: p.audience });

  /** Scout's pre-selected answer, and the owner's confirmed one if they gave it. The owner confirms with PUT /v1/business/profile { market }. */
  app.get("/v1/business/market", async (req) => {
    const p = await profileOf(req);
    return { suggestion: suggestionOf(p), market: p.market ?? null };
  });

  app.get<{ Querystring: { language?: string } }>("/v1/outreach/pitch", async (req) => {
    const p = await profileOf(req);
    const language = OutreachLanguage.safeParse(req.query.language);
    return Pitch.parse(draftPitch(p, language.success ? language.data : "hi-IN"));
  });

  app.post("/v1/outreach/prospects", async (req, reply) => {
    const projectId = o.project(req);
    const input = ProspectSearchInput.parse(req.body);
    const p = await profileOf(req);
    if (p.market !== "b2b" && p.market !== "both") {
      return o.fail(409, "validation_failed", "Confirm on your profile that you sell to other businesses, then search for them.");
    }
    if (!o.tools) return o.fail(503, "provider_unavailable", "Business search needs live research (TREG_TOKEN) or the replay sample.");
    const key = `${projectId}|${o.tools.mode}|${JSON.stringify(input).toLowerCase()}`;
    const hit = searches.get(key);
    if (hit && now().getTime() - hit.at < 30 * 60_000) return reply.header("x-scout-cache", "hit").send(hit.result);

    await o.enterRun(req);
    try {
      const spent = { microUsd: 0, calls: 0 };
      const origin = await locateBusiness(o.tools, p, (r) => ((spent.microUsd += r.costMicro), (spent.calls += 1))).catch(() => undefined);
      const result = ProspectSearch.parse(await findProspects({ input, tools: o.tools, self: { name: p.name, origin }, spent, now }));
      if (searches.size > 200) searches.clear();
      searches.set(key, { at: now().getTime(), result });
      return reply.status(201).send(result);
    } catch (e) {
      if (e instanceof ToolError && e.status === 429) return o.fail(429, "budget_exceeded", e.message);
      if (e instanceof Error && /Say what kind of businesses/.test(e.message)) return o.fail(400, "validation_failed", e.message);
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Could not search right now. Try again in a moment.");
    }
  });

  /** The id carries when the call started (seconds, base 36), signed with the workspace, so a poll knows how long to wait for the transcript. */
  const sign = (projectId: string, executionId: string, started: string) =>
    createHmac("sha256", o.dialer!.signingKey).update(`${projectId}:${executionId}:${started}`).digest("base64url").slice(0, 22);

  /** Whether the outreach screen can offer a real test call right now. Never lists the allowed numbers. */
  app.get("/v1/outreach/test-call", async (): Promise<TestCallStatus> => ({
    ready: !!o.dialer,
    quietHours: isQuietHours(now()),
    callsLeftToday: o.dialer ? callsLeft() : 0,
  }));

  app.post("/v1/outreach/calls", async (req, reply) => {
    const projectId = o.project(req);
    const input = OutreachCallInput.parse(req.body);
    const p = await profileOf(req);
    if (p.market !== "b2b" && p.market !== "both") return o.fail(409, "validation_failed", "Confirm on your profile that you sell to other businesses first.");

    if (input.mode === "simulated") {
      const call = simulateCall({ id: `sim_${randomBytes(8).toString("hex")}`, prospect: input.prospect, pitch: input.pitch, now });
      return reply.status(201).send(OutreachCall.parse(call));
    }

    // A real call: only to the team's own test phones, never to a business from the search.
    if (!o.dialer) return o.fail(503, "provider_unavailable", "Real test calls are not set up on this server (BOLNA_OUTREACH_AGENT_ID and OUTREACH_TEST_NUMBERS).");
    const to = e164(input.testNumber);
    if (!to || !o.dialer.allowed.has(to)) {
      return o.fail(403, "validation_failed", "Scout only rings the team's own test phones, and this number is not on the list. Add it to OUTREACH_TEST_NUMBERS on the server. Calls to businesses are simulated.");
    }
    if (isQuietHours(now())) return o.fail(409, "validation_failed", "No calls between 10 pm and 8 am India time.");
    if (callsLeft() <= 0) return o.fail(429, "budget_exceeded", "Today's test calls are used up.");
    dialled.push(now().getTime());

    const { pitch, prospect } = input;
    try {
      const { executionId } = await o.dialer.call({
        to,
        vars: {
          prospect_name: prospect.name,
          caller_business: pitch.callerBusiness,
          about: pitch.about ?? "",
          offer: pitch.offer,
          next_step: pitch.nextStep,
          language: pitch.language,
          business_brief: businessBrief(p),
          // The pitch's copy of the approved answers; the profile's when an older page sends none.
          approved_answers: answersBrief(pitch.answers ?? p.salesAnswers),
        },
      });
      const started = Math.floor(now().getTime() / 1000).toString(36);
      const call: OutreachCall = { id: `live_${executionId}.${started}.${sign(projectId, executionId, started)}`, prospectId: prospect.id, mode: "test_call", status: "calling", transcript: [], at: now().toISOString() };
      return reply.status(201).send(OutreachCall.parse(call));
    } catch (e) {
      app.log.error(e);
      return o.fail(502, "provider_unavailable", "Bolna could not place the call. Try again in a moment.");
    }
  });

  app.get<{ Params: { id: string }; Querystring: { prospect?: string } }>("/v1/outreach/calls/:id", async (req) => {
    const projectId = o.project(req);
    const m = /^live_([A-Za-z0-9-]{8,48})\.([0-9a-z]{1,8})\.([A-Za-z0-9_-]{22})$/.exec(req.params.id);
    if (!o.dialer || !m) return o.fail(404, "not_found", "No such call.");
    const [, executionId, started, sig] = m;
    const want = Buffer.from(sign(projectId, executionId!, started!));
    if (!timingSafeEqual(want, Buffer.from(sig!))) return o.fail(404, "not_found", "No such call.");

    const base = { id: req.params.id, prospectId: String(req.query.prospect ?? "").slice(0, 120), mode: "test_call" as const, at: now().toISOString() };
    const ex = await o.dialer.status(executionId!).catch(() => undefined);
    if (!ex) return OutreachCall.parse({ ...base, status: "calling", transcript: [] });
    const turns = ex.transcript ? transcriptTurns(ex.transcript) : [];
    if (UNANSWERED.has(ex.status)) return OutreachCall.parse({ ...base, status: "done", outcome: "no_answer", transcript: turns, summary: outcomeSummary("no_answer") });
    if (FAILED.has(ex.status)) return OutreachCall.parse({ ...base, status: "failed", transcript: turns, error: (ex.error ?? `Call ${ex.status}`).slice(0, 300) });
    if (!ANSWERED.has(ex.status)) return OutreachCall.parse({ ...base, status: "calling", transcript: turns });
    // Ended, but nothing from the business yet: the transcript may still be on its way, so keep the caller polling until the deadline.
    const waiting = now().getTime() - parseInt(started!, 36) * 1000 < TRANSCRIPT_DEADLINE_MS;
    if (!turns.some((t) => t.speaker === "business") && waiting) return OutreachCall.parse({ ...base, status: "calling", transcript: turns });
    const outcome = outcomeFromTurns(turns);
    return OutreachCall.parse({ ...base, status: "done", outcome, transcript: turns, summary: outcomeSummary(outcome) });
  });
}
