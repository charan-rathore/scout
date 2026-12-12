import { createHash } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { MAX_AUDIO_BYTES, MAX_SPEAK_CHARS, STRUCTURED_TASK_NAMES, checkStructuredInput, type Ai, type AiLang, type Limits, type StructuredTask } from "./index.js";

const Lang = z.enum(["hi-IN", "en-IN"]);
const SpeakBody = z.object({ text: z.string().min(1).max(MAX_SPEAK_CHARS), lang: Lang, voice: z.enum(["scout", "narrator"]).default("scout") });
const StructureBody = z.object({ task: z.enum(STRUCTURED_TASK_NAMES as [StructuredTask, ...StructuredTask[]]), input: z.unknown() });
const UnderstandBody = z.object({ text: z.string().min(1).max(600), ctx: z.record(z.string(), z.unknown()).default({}) });

interface Opts {
  ai?: Ai;
  limits?: Limits;
  /** Whether a live Talk to Scout call can be started (POST /v1/ai/realtime). */
  realtime?: boolean;
  /** Called first on every route (shared-secret auth). */
  guard?: (req: FastifyRequest) => void;
  /** Throws an HTTP error; supplied by app.ts so errors use the same envelope. */
  fail: (status: number, code: "validation_failed" | "budget_exceeded" | "provider_unavailable", message: string, details?: unknown) => never;
}

export async function registerAiRoutes(app: FastifyInstance, o: Opts) {
  const { ai, limits, fail } = o;
  const speechCache = new Map<string, { audio: Uint8Array; mime: string; provider: string }>(); // saves credits on repeated sentences

  const enter = async (req: FastifyRequest) => {
    o.guard?.(req);
    const r = await limits?.check(req.ip);
    if (r && !r.ok) fail(429, "budget_exceeded", r.reason === "daily" ? "Scout cloud's daily AI budget is used up. Falling back to offline mode." : "Too many requests. Try again in a moment.", { retryAfterSeconds: r.retryAfterSeconds });
  };
  const unavailable = () => fail(503, "provider_unavailable", "No AI backend is reachable. The app falls back to browser speech and rules.");

  app.get("/v1/ai/capabilities", async (req) => {
    o.guard?.(req);
    const caps = ai ? await ai.capabilities() : { transcribe: "off" as const, speak: "off" as const, understand: "off" as const, label: "Offline (browser speech and rules)" };
    return { ...caps, realtime: o.realtime ? "on" : "off" };
  });

  await app.register(async (r) => {
    r.addContentTypeParser(/^audio\/.*/, { parseAs: "buffer", bodyLimit: MAX_AUDIO_BYTES }, (_req, body, done) => done(null, body));

    r.post<{ Querystring: { lang?: string; script?: string } }>("/v1/ai/transcribe", { bodyLimit: MAX_AUDIO_BYTES }, async (req) => {
      await enter(req);
      const audio = req.body as Buffer | undefined;
      if (!Buffer.isBuffer(audio) || audio.length < 200) fail(400, "validation_failed", "Send the recorded audio as the request body (content-type audio/webm, audio/ogg, audio/mp4 or audio/wav).");
      const lang = req.query.lang === "en-IN" || req.query.lang === "hi-IN" ? (req.query.lang as AiLang) : "auto";
      if (!ai) unavailable();
      const t = await ai!.transcribe(audio!, String(req.headers["content-type"] ?? "audio/webm"), lang, req.query.script === "roman" ? "roman" : undefined);
      if (!t) unavailable();
      return t;
    });
  });

  app.post("/v1/ai/speak", async (req, reply) => {
    await enter(req);
    const p = SpeakBody.safeParse(req.body);
    if (!p.success) fail(400, "validation_failed", "Body must be {text (1 to 400 characters), lang: hi-IN | en-IN}.", p.error.issues);
    const { text, lang, voice } = p.data!;
    if (!ai) unavailable();
    const key = createHash("sha256").update(`${voice}\n${lang}\n${text}`).digest("hex");
    let hit = speechCache.get(key);
    let tier = "cache";
    if (!hit) {
      const s = await ai!.speak(text, lang, voice);
      if (!s) unavailable();
      hit = { audio: s!.audio, mime: s!.mime, provider: s!.provider };
      tier = s!.tier;
      speechCache.set(key, hit);
      if (speechCache.size > 80) speechCache.delete(speechCache.keys().next().value as string);
    }
    return reply.header("content-type", hit.mime).header("x-ai-provider", hit.provider).header("x-ai-tier", tier).header("cache-control", "private, max-age=3600").send(Buffer.from(hit.audio));
  });

  /** Named JSON tasks only (see structured.ts): the prompt lives on this server, so this is not an open model proxy. */
  app.post("/v1/ai/structure", async (req) => {
    await enter(req);
    const p = StructureBody.safeParse(req.body);
    if (!p.success) fail(400, "validation_failed", "Body must be {task, input}.", p.error.issues);
    const problem = checkStructuredInput(p.data!.task, p.data!.input);
    if (problem) fail(400, "validation_failed", problem);
    const r = await ai?.structured(p.data!.task, p.data!.input);
    if (!r) unavailable();
    return { result: r!.value };
  });

  app.post("/v1/ai/understand", async (req) => {
    await enter(req);
    const p = UnderstandBody.safeParse(req.body);
    if (!p.success) fail(400, "validation_failed", "Body must be {text, ctx}.", p.error.issues);
    const model = ai?.intentModel();
    if (!model) unavailable();
    try {
      return { proposal: await model!.propose(p.data!.text, p.data!.ctx as never) };
    } catch {
      return unavailable();
    }
  });
}
