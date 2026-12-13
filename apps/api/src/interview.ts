import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { BusinessProfile, type ApiError, type ShopFactInput } from "@scout/contracts";
import { createWebSession, getExecution, isQuietHours, placeCall, type BolnaExecution } from "./bolna.js";
import type { Ai } from "./ai/index.js";
import type { CallRecord, CallRepo } from "./interview-calls.js";
import type { ProfileRepo } from "./profiles.js";

/**
 * The 3-minute onboarding interview. Bolna talks to the owner (by phone or in the browser); when the call is over Scout reads the
 * transcript once, keeps only what the owner said about their business, and fills those profile fields marked `interview`.
 * The owner then reviews and confirms them like any other field. The call table stores no transcript and no phone number; the
 * transcript goes to the workspace's user memory (MEM-01, phone numbers removed), which the owner can read and delete.
 */

export interface CallProvider {
  mode: "live" | "replay";
  startPhone(o: { to: string; session: string }): Promise<{ executionId: string }>;
  /** A browser call session, returned as the provider sent it, and the execution id if the provider said which call it is. */
  startWeb(o: { session: string }): Promise<{ session: Record<string, unknown>; executionId?: string }>;
  execution(id: string): Promise<BolnaExecution>;
}

export interface InterviewModel {
  extract(transcript: string): Promise<unknown>;
}

export interface InterviewLimits {
  perProjectPerDay: number;
  perDay: number;
}

export function liveCallProvider(o: { apiKey: string; agentId: string; from?: string }, send: typeof fetch = fetch): CallProvider {
  return {
    mode: "live",
    async startPhone({ to, session }) {
      const r = await placeCall(o.apiKey, { agentId: o.agentId, to, session, from: o.from }, send);
      return { executionId: r.execution_id };
    },
    async startWeb({ session }) {
      const web = await createWebSession(o.apiKey, { agentId: o.agentId, session }, send);
      return { session: web, executionId: typeof web.run_id === "string" ? web.run_id : undefined };
    },
    execution: (id) => getExecution(o.apiKey, id, send),
  };
}

export function interviewModel(ai?: Ai): InterviewModel | undefined {
  return ai && {
    async extract(transcript) {
      const r = await ai.structured("interview_profile", { transcript });
      if (!r) throw new Error("no AI backend reachable");
      return r.value;
    },
  };
}

/** A recorded sample so the whole flow can be shown without placing a call. It is labelled as a sample wherever it appears. */
export const REPLAY_TRANSCRIPT = [
  "assistant: Namaste! Is call mein hum aapke business ke baare mein chaar sawaal poochhenge. Shuru karein?",
  "user: Haan, bilkul.",
  "assistant: Aap kya bechte hain, aur prices kitne se kitne tak hain?",
  "user: We sell filter coffee, masala chai and fresh samosas. Chai is forty rupees and a coffee with a snack goes up to two hundred.",
  "assistant: Aapke customers kaun hain?",
  "user: Mostly college students and people from the offices nearby.",
  "assistant: Customers aapko kis se compare karte hain?",
  "user: Chai Point and the bakery on the corner.",
  "assistant: Aur kaunsi languages bolte hain?",
  "user: Hindi and English.",
].join("\n");

export const replayCalls: { provider: CallProvider; model: InterviewModel } = {
  provider: {
    mode: "replay",
    async startPhone() {
      return { executionId: "replay-sample" };
    },
    async startWeb() {
      return { session: { replay: true }, executionId: "replay-sample" };
    },
    async execution() {
      return { status: "completed", transcript: REPLAY_TRANSCRIPT };
    },
  },
  model: {
    async extract(transcript) {
      if (transcript !== REPLAY_TRANSCRIPT) throw new Error("The replay interview only understands its own sample.");
      return {
        offerings: ["Filter coffee", "Masala chai", "Fresh samosas"], priceRange: { min: 40, max: 200 },
        audience: "College students and people who work in nearby offices.", competitors: ["Chai Point", "A bakery on the corner"], languages: ["Hindi", "English"],
      };
    },
  },
};

const InterviewFields = z.object({
  offerings: z.array(z.string().trim().min(1).max(80)).max(8).optional(),
  priceRange: z.object({ min: z.number().nonnegative().max(10_000_000).optional(), max: z.number().positive().max(10_000_000).optional() }).optional(),
  audience: z.string().trim().min(1).max(240).optional(),
  competitors: z.array(z.string().trim().min(1).max(80)).max(5).optional(),
  languages: z.array(z.string().trim().min(1).max(30)).max(4).optional(),
});

const StoryFields = z.object({
  story: z.object({
    since: z.string().trim().min(2).max(200).optional(),
    special: z.string().trim().min(2).max(200).optional(),
    signature: z.string().trim().min(2).max(200).optional(),
    landmark: z.string().trim().min(2).max(200).optional(),
    offer: z.string().trim().min(2).max(200).optional(),
  }).partial().optional().catch(undefined),
});
const STORY: Array<[keyof NonNullable<z.infer<typeof StoryFields>["story"]>, ShopFactInput["kind"], string]> = [
  ["since", "note", "How it started"],
  ["special", "note", "What makes it different"],
  ["signature", "product", "What customers come back for"],
  ["landmark", "note", "Landmark near the shop"],
  ["offer", "plan", "Offer running now"],
];

/**
 * The owner's story from the interview, as shop facts: how it started, what makes it different, the item people come back for, a
 * landmark and a running offer. The storyboard writer reads them as business data ("memory.told"), so a reel can say "since 1986".
 */
export function interviewFacts(raw: unknown): ShopFactInput[] {
  const story = StoryFields.safeParse(raw).data?.story ?? {};
  return STORY.flatMap(([key, kind, label]) => (story[key] ? [{ kind, text: `${label}: ${story[key]!.replace(/\s+/g, " ")}`.slice(0, 400), source: "owner" as const }] : []));
}

/** Put the interview's answers on the profile. The owner's own edits (`manual`) are never overwritten; the profile goes back to unconfirmed. */
export function mergeInterview(profile: BusinessProfile, raw: unknown) {
  const fields = InterviewFields.parse(raw);
  const next = { ...profile, fieldSources: { ...profile.fieldSources } } as Record<string, unknown> & BusinessProfile;
  const applied: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || (Array.isArray(value) && !value.length) || profile.fieldSources[key] === "manual") continue;
    if (key === "priceRange") {
      const range = value as { min?: number; max?: number };
      if ((range.min === undefined && range.max === undefined) || (range.min !== undefined && range.max !== undefined && range.min > range.max)) continue;
      next.priceRange = { ...range, currency: "INR" };
    } else {
      next[key] = value;
    }
    next.fieldSources[key] = "interview";
    applied.push(key);
  }
  if (!applied.length) return { profile, applied };
  return { profile: BusinessProfile.parse({ ...next, confirmed: false, updatedAt: new Date().toISOString() }), applied };
}

type Code = ApiError["error"]["code"];
const CALL_FAILED = new Set(["no-answer", "busy", "failed", "canceled", "error", "balance-low"]);
const CALL_ENDING = new Set(["stopped", "call-disconnected"]);
// Allow a minute for Bolna to finalize the transcript after the five-minute call limit.
const TRANSCRIPT_DEADLINE_MS = 6 * 60_000;
const RECOVERY_WINDOW_MS = 24 * 60 * 60_000;
const NOT_ANSWERED = "The call wasn’t answered or ended early. You can try again.";
const NO_ANSWERS = "Scout didn’t hear enough on the call to add anything. You can try again.";
const hasAnswers = (transcript?: string): transcript is string => !!transcript && /^user[ \t]*:[ \t]*\S/im.test(transcript);
const recoverable = (c: CallRecord) => c.status === "failed" && c.error === NOT_ANSWERED &&
  Date.now() - Date.parse(c.createdAt) < RECOVERY_WINDOW_MS;

const Consent = z.literal(true, { error: "Agree to the call recording to continue." });
const PhoneBody = z.object({ phone: z.string().trim().regex(/^\+91[6-9]\d{9}$/, "Enter an Indian mobile number like +919876543210."), consent: Consent });
const WebBody = z.object({ consent: Consent });
const Id = z.string().regex(/^call_[a-f0-9]{20}$/);

interface Options {
  project: (req: FastifyRequest) => string;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
  profiles: ProfileRepo;
  calls: CallRepo;
  provider?: CallProvider;
  model?: InterviewModel;
  limits: InterviewLimits;
  /** Path secret for Bolna's call-finished webhook. Unset = no webhook route. */
  webhookSecret?: string;
  /** What was said, once a call has the owner's answers: the user memory keeps it (MEM-01). */
  onTranscript?: (call: CallRecord, transcript: string, mode: "live" | "replay") => Promise<void>;
  /** The owner's story from the call (`interviewFacts`), kept as shop facts the storyboard writer reads. */
  onFacts?: (call: CallRecord, facts: ShopFactInput[]) => Promise<void>;
  now?: () => Date;
}

const publicView = (c: CallRecord) => ({ id: c.id, channel: c.channel, status: c.status, applied: c.applied, error: c.error });

export async function registerInterviewRoutes(app: FastifyInstance, o: Options) {
  const { provider, calls } = o;
  const finishFailed = async (c: CallRecord, message: string) => {
    await calls.finish(c.id, "failed", [], message);
    return { ...c, status: "failed" as const, error: message };
  };

  /** Read the finished call once, fill the profile, and record the result. Safe to call twice: only one caller gets to process. */
  async function complete(c: CallRecord, transcript: string | undefined) {
    const recoverFrom = recoverable(c) ? NOT_ANSWERED : undefined;
    if (!(await calls.claim(c.id, recoverFrom))) return (await calls.byId(c.id)) ?? c;
    try {
      if (!hasAnswers(transcript)) return await finishFailed(c, NO_ANSWERS);
      // the owner said it, whether or not the notes can be read from it
      await o.onTranscript?.(c, transcript, provider?.mode ?? "live").catch((error) => app.log.warn(error, "Could not keep the call in the user memory"));
      if (!o.model) return await finishFailed(c, "Reading the call needs the AI, which isn’t available on this server.");
      const answers = await o.model.extract(transcript.slice(0, 11_000));
      const profile = await o.profiles.latest(c.projectId);
      if (!profile || Date.parse(profile.createdAt) > Date.parse(c.createdAt)) {
        return await finishFailed(c, "The business profile changed during the call. Start a new interview for this profile.");
      }
      const merged = mergeInterview(profile, answers);
      const facts = interviewFacts(answers);
      // A recorded sample's story is not this owner's, so only a live call adds to "What you told Scout".
      const kept = facts.length && o.onFacts && provider?.mode !== "replay"
        ? await o.onFacts(c, facts).then(() => true, (error) => (app.log.warn(error, "Could not keep the owner's story as shop facts"), false))
        : false;
      const retrievedAt = new Date().toISOString();
      await o.profiles.put({
        ...merged.profile,
        websiteContacts: profile.websiteContacts,
        sources: [...merged.profile.sources, { kind: "interview", provider: "bolna", callId: c.id, mode: provider?.mode ?? "live", retrievedAt }],
        updatedAt: retrievedAt,
      });
      const applied = kept ? [...merged.applied, "story"] : merged.applied;
      await calls.finish(c.id, "done", applied);
      return { ...c, status: "done" as const, applied, error: null };
    } catch (error) {
      app.log.warn(error, "Could not turn the onboarding call into profile notes");
      return await finishFailed(c, "Scout couldn’t read the call notes. You can try again.");
    }
  }

  async function settle(c: CallRecord, status: string, transcript?: string) {
    if (recoverable(c)) {
      return status === "completed" && hasAnswers(transcript) && (await calls.latest(c.projectId))?.id === c.id
        ? complete(c, transcript) : c;
    }
    if (status === "completed") return complete(c, transcript);
    if (CALL_ENDING.has(status)) {
      if (hasAnswers(transcript)) return complete(c, transcript);
      // The stored call remains pollable until Bolna has a transcript, but the UI can show that the call ended.
      if (Date.now() - Date.parse(c.createdAt) < TRANSCRIPT_DEADLINE_MS) return { ...c, status: "processing" as const };
    } else if (!CALL_FAILED.has(status)) {
      return c;
    }
    if (!(await calls.claim(c.id))) return (await calls.byId(c.id)) ?? c;
    // a call that broke off can still hold what the owner had said
    if (hasAnswers(transcript)) await o.onTranscript?.(c, transcript, provider?.mode ?? "live").catch((error) => app.log.warn(error, "Could not keep the call in the user memory"));
    return finishFailed(c, CALL_FAILED.has(status) ? NOT_ANSWERED : NO_ANSWERS);
  }

  async function refresh(c: CallRecord) {
    if ((c.status !== "calling" && !recoverable(c)) || !c.executionId || !provider) return c;
    let execution: BolnaExecution;
    try {
      execution = await provider.execution(c.executionId);
    } catch (error) {
      app.log.warn(error, "Could not read the onboarding call");
      return c;
    }
    return settle(c, execution.status, execution.transcript);
  }

  async function begin(req: FastifyRequest, channel: CallRecord["channel"]) {
    if (!provider || !o.model) o.fail(503, "provider_unavailable", "The onboarding interview isn’t switched on for this Scout server.");
    const projectId = o.project(req);
    if (!(await o.profiles.latest(projectId))) o.fail(422, "clarification_needed", "Build the business profile first. The interview adds to it.");
    const workspaceLimit = o.limits.perProjectPerDay;
    if (workspaceLimit > 0 && (await calls.countToday(projectId)) >= workspaceLimit) o.fail(429, "budget_exceeded", "You’ve used today’s interview calls for this workspace. Try again tomorrow.");
    if (o.limits.perDay > 0 && (await calls.countToday()) >= o.limits.perDay) o.fail(429, "budget_exceeded", "Scout has made all of today’s interview calls. Try again tomorrow.");
    return calls.create(projectId, channel);
  }

  app.get("/v1/onboarding/call", async (req) => {
    const projectId = o.project(req);
    const workspaceLimit = o.limits.perProjectPerDay;
    const [used, recent] = await Promise.all([workspaceLimit > 0 ? calls.countToday(projectId) : 0, provider && calls.latest(projectId)]);
    const active = recent && (recent.status === "calling" || recent.status === "processing") &&
      Date.now() - Date.parse(recent.createdAt) < 8 * 60_000 && (recent.channel === "phone" || recent.executionId || o.webhookSecret);
    const recovered = recent && recoverable(recent) && o.model ? await refresh(recent) : undefined;
    return { available: Boolean(provider && o.model), mode: provider?.mode ?? null, remaining: workspaceLimit > 0 ? Math.max(0, workspaceLimit - used) : null,
      ...(active ? { active: publicView(recent) } : {}),
      ...(recovered?.status === "done" ? { recovered: publicView(recovered) } : {}) };
  });

  app.post("/v1/onboarding/call/phone", async (req, reply) => {
    const body = PhoneBody.safeParse(req.body);
    if (!body.success) return o.fail(400, "validation_failed", body.error.issues[0]?.message ?? "Check the number.");
    if (provider?.mode === "live" && isQuietHours(o.now?.())) o.fail(409, "validation_failed", "Scout doesn’t phone between 10 pm and 8 am India time. Use the browser call, or try in the morning.");
    const call = await begin(req, "phone");
    try {
      const { executionId } = await provider!.startPhone({ to: body.data.phone, session: call.id });
      await calls.setExecution(call.id, executionId);
    } catch (error) {
      app.log.error(error, "Could not place the onboarding call");
      await calls.finish(call.id, "failed", [], "The call could not be placed.");
      return o.fail(502, "provider_unavailable", "Scout couldn’t place the call right now. Check the number, or try again in a moment.");
    }
    return reply.status(201).send({ id: call.id, status: "calling" });
  });

  /** Browser calls take two steps: this creates the call, and the SDK then asks `/session` for its single-use session. */
  app.post("/v1/onboarding/call/web", async (req, reply) => {
    const body = WebBody.safeParse(req.body);
    if (!body.success) return o.fail(400, "validation_failed", body.error.issues[0]?.message ?? "Agree to the call recording to continue.");
    const call = await begin(req, "web");
    return reply.status(201).send({ id: call.id, status: "calling" });
  });

  app.post<{ Params: { id: string } }>("/v1/onboarding/call/:id/session", async (req, reply) => {
    const id = Id.safeParse(req.params.id);
    const call = id.success ? await calls.get(o.project(req), id.data) : null;
    if (!call || call.channel !== "web" || !provider) return o.fail(404, "not_found", "That call could not be found.");
    if (call.status !== "calling" || call.executionId || Date.now() - Date.parse(call.createdAt) > 10 * 60_000) return o.fail(409, "revision_conflict", "This call has already started. Start a new one.");
    try {
      const web = await provider.startWeb({ session: call.id });
      if (web.executionId) await calls.setExecution(call.id, web.executionId);
      return reply.header("Cache-Control", "private, no-store").send(web.session);
    } catch (error) {
      app.log.error(error, "Could not start the browser call");
      await calls.finish(call.id, "failed", [], "The call could not start.");
      return o.fail(502, "provider_unavailable", "Scout couldn’t start the call right now. Try again in a moment.");
    }
  });

  app.get<{ Params: { id: string } }>("/v1/onboarding/call/:id", async (req, reply) => {
    const id = Id.safeParse(req.params.id);
    const call = id.success ? await calls.get(o.project(req), id.data) : null;
    if (!call) return o.fail(404, "not_found", "That call could not be found.");
    return reply.header("Cache-Control", "private, no-store").send(publicView(await refresh(call)));
  });

  if (o.webhookSecret) {
    const secret = Buffer.from(o.webhookSecret);
    /** Bolna posts the call record here when a call changes state. The secret in the path stands in for a signature, which Bolna does not document. */
    app.post<{ Params: { secret: string } }>("/v1/onboarding/call/webhook/:secret", async (req, reply) => {
      const given = Buffer.from(req.params.secret);
      if (given.length !== secret.length || !timingSafeEqual(given, secret)) return reply.status(404).send();
      const payload = (req.body ?? {}) as { id?: unknown; status?: unknown; transcript?: unknown; context_details?: { session?: unknown } };
      const session = payload.context_details?.session;
      const call = (typeof payload.id === "string" && (await calls.byExecution(payload.id))) || (typeof session === "string" && Id.safeParse(session).success ? await calls.byId(session) : null);
      if (call && (call.status === "calling" || recoverable(call)) && typeof payload.status === "string" &&
        (payload.status === "completed" || CALL_ENDING.has(payload.status) || CALL_FAILED.has(payload.status))) {
        if (!call.executionId && typeof payload.id === "string") await calls.setExecution(call.id, payload.id);
        await settle(call, payload.status, typeof payload.transcript === "string" ? payload.transcript : undefined);
      }
      return reply.status(200).send({ ok: true });
    });
  }
}
