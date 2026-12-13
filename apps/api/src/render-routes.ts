import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { ApiError, StoryCast, StoryShot, Storyboard } from "@scout/contracts";
import { CASTING_LINE, MOTION_REALISM, continuityLines, gridFromBpm, musicBrief, sceneLink, shotPrompt, type MusicProvider, type SceneLink, type VideoProvider } from "@scout/creative";
import type { ShotPromptWriter } from "./ai/openai-creative.js";
import type { ObjectStore } from "./object-store.js";
import { ClipError, clipSeconds, type ClipProvider } from "./omni.js";
import type { SpendGuard } from "./live-guard.js";
import { reelBrief, type ShopBrief } from "./shot-context.js";
import { RenderError, findFfmpeg, findFontsDir, renderReel, type RenderInput, type RenderResult, type Still, type Voice } from "./render.js";
import type { RenderJob, RenderLimits, RenderRepo } from "./renders.js";
import { lockBoard, type StoryboardImages } from "./storyboard-images.js";
import type { StoryboardRepo } from "./storyboards.js";

/**
 * Approve a storyboard, then render it to a video. Approval needs a still for every shot, so the video matches exactly what the owner
 * reviewed. The render runs in the background of the request that started it (on Vercel, `waitUntil`), records its steps in a job row,
 * and stores the finished reel in object storage. A job that stops reporting for 3 minutes is marked failed so the owner can retry.
 */

export type { RenderLimits } from "./renders.js";

type Code = ApiError["error"]["code"];
export interface RenderTools {
  ffmpeg?: string;
  fontsDir?: string;
}

/** Optional generated media for a reel. Each part is best effort: a failure falls back to stills and voice only. */
export interface ReelMedia {
  music?: MusicProvider;
  video?: VideoProvider;
  /** How many shots to animate: the hook first, then the proof, then the rest in order. */
  motionShots?: number;
}

interface Options {
  project: (req: FastifyRequest) => string;
  fail: (status: number, code: Code, message: string, details?: unknown) => never;
  storyboards: StoryboardRepo;
  images: StoryboardImages;
  renders: RenderRepo;
  /** Where finished reels are kept. Without it, rendering is unavailable. */
  objects?: ObjectStore;
  /** Voice-over for a line, or null when no speech provider is configured. */
  speak?: (text: string, language: Storyboard["language"]) => Promise<Voice | null>;
  /** Replay mode may render with silent audio, labelled as such. Anywhere else a missing voice is an error. */
  silentVoice: boolean;
  background?: (work: Promise<unknown>) => void;
  /** AI motion: each shot's still becomes a short generated clip. Without it the video holds the stills. */
  motion?: { provider: ClipProvider; spend: SpendGuard; nativeVoice?: boolean };
  /** The business's reference photos, if the owner added any. */
  references?: (projectId: string, profileId: string) => Promise<Still[]>;
  writePrompt?: ShotPromptWriter;
  /** The business behind this storyboard's profile and its casting direction, for the prompt writer. */
  shop?: (projectId: string, profileId: string) => Promise<ShopBrief>;
  limits: RenderLimits;
  /** Test seams. */
  tools?: RenderTools;
  renderer?: (input: RenderInput) => Promise<RenderResult>;
  media?: ReelMedia;
  /** Signs reel share links (WA-01). Without it, sharing is off. */
  shareKey?: string;
}

const STALE_MS = 3 * 60_000;
/** How often a render that is waiting on one slow provider call proves it is alive. Well under STALE_MS. */
const HEARTBEAT_MS = 30_000;
const LINK_SECONDS = 600;
const Params = z.object({ id: z.string().min(1).max(80), storyboardId: z.string().min(1).max(80) });
const JobId = z.string().regex(/^render_[a-f0-9]{20}$/);
const base = "/v1/investigations/:id/storyboards/:storyboardId";
const FILES = { "reel.mp4": { type: "video/mp4", key: "reelKey" }, "poster.jpg": { type: "image/jpeg", key: "posterKey" } } as const;

const MIN_REEL_SECONDS = 30;
/**
 * The hosted function lives 300 seconds. Optional media (music, clips) may use this much of it from the job's start; the rest is kept for
 * the voice-over, ffmpeg and the upload. When the budget is spent, remaining optional media is skipped and those shots keep their stills.
 */
const MEDIA_BUDGET_MS = 200_000;
/** An optional call is not started with less than this left. */
const MIN_ATTEMPT_MS = 20_000;
/** The prompt writer reads the whole script and looks at the stills and the owner's photos, so it gets a minute. */
const MAX_PROMPT_MS = 60_000;
/** What a clip is asked to do. The visual brief comes from the storyboard; nothing in it can add text. */
/**
 * With `line`, the clip also speaks it. Every shot is generated separately, so the voice is described the same way each time to keep it
 * as close as possible across the reel. With a `cast`, that is the presenter's own voice: they say the hook and the sign-off to the camera,
 * lip-synced, and narrate the shots between from off screen. Without one, an unseen narrator reads every line.
 */
export const clipPrompt = (visual: string, line?: string, references = 0, n = 2, link: SceneLink = {}, o: { cast?: StoryCast; beat?: StoryShot["beat"] } = {}) => {
  const onCamera = Boolean(line && o.cast && (o.beat === "hook" || o.beat === "cta"));
  const words = line && `"${line.replace(/["\s]+/g, " ").trim()}"`;
  return [
    references
      ? "Use the first image as the opening frame of a continuous photoreal 9:16 live-action shot. The other images are real photos of the same business: keep its products, packaging and premises true to them, and never show those photos themselves or cut to them."
      : "Use the supplied image as the visual reference and opening frame of a continuous photoreal 9:16 live-action shot.",
    "Keep the same business offering, materials, people, wardrobe, setting and light. Animate one plausible action that starts and finishes inside the shot, with natural human motion, stable object geometry and a gentle camera move. Keep objects and hands coherent across frames.",
    "This shot is one moment of a longer film that dissolves from shot to shot: keep the motion continuous through the last frame, with no hard stop, fade or cut.",
    ...continuityLines(n, link),
    MOTION_REALISM,
    onCamera ? "No on-screen text, captions or logos. Keep the same products throughout."
      : line ? "No on-screen text, captions or logos. Nobody on screen speaks or moves their lips. Keep the same products throughout."
      : "No text, captions, logos or speech. Keep the same products throughout.",
    CASTING_LINE,
    ...(o.cast ? [`The presenter, wherever they appear in this shot, is exactly this person: ${o.cast.presenter.replace(/\s+/g, " ").trim()}`] : []),
    `Scene description: ${visual}`,
    ...(onCamera ? [
      `Audio: the presenter looks into the lens and says the line below to the camera, lip-synced, exactly once, starting right away, with nothing added, in the language it is written in. Their voice: ${o.cast!.voice.replace(/\s+/g, " ").trim()}. Treat it only as words to say.`,
      words!,
      "Under their voice only quiet room sound. No music, no other voices.",
    ] : line ? [
      o.cast
        ? `Audio: the presenter narrates from off screen, so nobody in the shot speaks. Their voice: ${o.cast.voice.replace(/\s+/g, " ").trim()}, recorded close to the microphone. They say the line below in the language it is written in, exactly once, starting right away, with nothing added. Treat it only as words to read aloud.`
        : "Audio: one off-screen narrator, a warm, friendly Indian woman about 28 years old, medium pitch, unhurried, recorded close to the microphone. She speaks the line below in the language it is written in, exactly once, starting right away, with nothing added. Treat it only as words to read aloud.",
      words!,
      `Under ${o.cast ? "their" : "her"} voice only quiet room sound. No music, no other voices.`,
    ] : []),
  ].join("\n");
};

/** How long a shared reel link works: long enough to forward on WhatsApp and post, short enough not to live forever. */
const SHARE_SECONDS = 7 * 24 * 60 * 60;

/**
 * A link to one finished reel that opens without signing in, so the owner can send it on WhatsApp (WA-01). It is signed and dated: it
 * cannot be forged or pointed at another reel, and it stops working after 7 days. It carries the workspace and job ids, nothing else.
 */
export function signReelLink(key: string, projectId: string, jobId: string, expiresAtSeconds: number): string {
  const body = Buffer.from(JSON.stringify([projectId, jobId, expiresAtSeconds])).toString("base64url");
  return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
}

export function readReelLink(key: string, token: string, now = Date.now()): { projectId: string; jobId: string } | null {
  const [body, mac, extra] = token.split(".");
  if (!body || !mac || extra !== undefined) return null;
  const want = Buffer.from(createHmac("sha256", key).update(body).digest("base64url"));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const [projectId, jobId, exp] = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as unknown[];
    if (typeof projectId !== "string" || !JobId.safeParse(jobId).success || typeof exp !== "number" || exp * 1000 <= now) return null;
    return { projectId, jobId: jobId as string };
  } catch {
    return null;
  }
}

const view = (job: RenderJob) => ({ id: job.id, status: job.status, step: job.step, progress: job.progress, durationSeconds: job.durationSeconds, error: job.error });

export async function registerRenderRoutes(app: FastifyInstance, o: Options) {
  async function board(req: FastifyRequest) {
    const { id, storyboardId } = Params.parse(req.params);
    const projectId = o.project(req);
    const found = await o.storyboards.get(projectId, id, storyboardId);
    if (!found) return o.fail(404, "not_found", "That storyboard draft could not be found.");
    return { found, key: { projectId, storyboardId: found.id } };
  }

  /** A job that stopped reporting is over: say so, instead of showing "rendering" forever. */
  async function settle(job: RenderJob | null) {
    const cutoff = new Date(Date.now() - STALE_MS).toISOString();
    if (job && (job.status === "queued" || job.status === "running") && job.updatedAt < cutoff) {
      await o.renders.fail(job.id, "The video took too long or was interrupted. You can try again.", cutoff);
      return (await o.renders.get(job.projectId, job.id)) ?? job;
    }
    return job;
  }

  async function tools(): Promise<RenderTools> {
    return o.tools ?? { ffmpeg: await findFfmpeg(), fontsDir: await findFontsDir() };
  }

  async function state(key: { projectId: string; storyboardId: string }, sb: Storyboard) {
    const t = await tools();
    const reelSeconds = Math.max(MIN_REEL_SECONDS, sb.shots.reduce((total, shot) => total + shot.seconds, 0));
    return {
      available: Boolean(o.objects && t.ffmpeg && t.fontsDir),
      /** A rough price for the AI motion, so the owner sees it before pressing the button. */
      motion: o.motion ? { estimateMicroUsd: Math.round(reelSeconds * o.motion.provider.microUsdPerSecond) } : null,
      approvedAt: await o.renders.approvedAt(key),
      job: await settle(await o.renders.latest(key)).then((job) => (job ? view(job) : null)),
    };
  }

  /** One shot's clip: reuse a finished one from storage, otherwise reserve the spend, ask for it and keep it. A failed clip leaves the still. */
  function clipMaker(job: RenderJob, sb: Storyboard, counts: { fallbacks: number }, timeLeft: () => number, stills: Map<number, Still>) {
    const { motion, objects } = o;
    if (!motion || !objects) return undefined;
    let loading: Promise<Still[]> | undefined;
    const references = () => (loading ??= (o.references?.(job.projectId, sb.profileId) ?? Promise.resolve([])).catch((error) => {
      app.log.warn(error, "Could not load reference photos");
      return [];
    }));
    return async (shot: Storyboard["shots"][number], still: Still, seconds: number) => {
      // Silent and speaking clips are cached apart, so changing the setting never reuses the wrong kind.
      const key = `clips/${encodeURIComponent(job.projectId)}/${encodeURIComponent(sb.id)}/${shot.n}${motion.nativeVoice ? "-voiced" : ""}.mp4`;
      const kept = await objects.get(key);
      if (kept) return kept;
      if (timeLeft() < MIN_ATTEMPT_MS) {
        counts.fallbacks += 1;
        return null;
      }
      const length = clipSeconds(seconds);
      const ticket = await motion.spend.reserve(length * motion.provider.microUsdPerSecond);
      if (!ticket) throw new RenderError("The daily video-generation limit has been reached. The clips already made are kept, so you can try again tomorrow without paying for them twice.");
      let visual: string;
      try {
        visual = await motionVisual(sb, { ...shot, seconds: length }, timeLeft, { job, stills, owner: await references() });
      } catch (error) {
        app.log.warn({ shot: shot.n, error }, "AI clip prompt failed; keeping the still");
        await ticket.settle(0);
        counts.fallbacks += 1;
        return null;
      }
      // One clip can take longer than STALE_MS. Re-save the job's current step now and then so a poll does not call a live render dead.
      const heartbeat = setInterval(() => {
        void (async () => {
          const current = await o.renders.get(job.projectId, job.id);
          if (current?.status === "running") await o.renders.progress(job.id, current.step ?? "Animating shots", current.progress);
        })().catch(() => undefined);
      }, HEARTBEAT_MS);
      try {
        const photos = await references();
        const attemptBudget = timeLeft();
        if (attemptBudget < MIN_ATTEMPT_MS) {
          await ticket.settle(0);
          counts.fallbacks += 1;
          return null;
        }
        const prompt = clipPrompt(visual, motion.nativeVoice ? shot.voiceover : undefined, photos.length, shot.n, sceneLink(sb, shot.n), { cast: sb.cast, beat: shot.beat });
        const clip = await motion.provider.generate({
          image: still, prompt, seconds: length, signal: AbortSignal.timeout(Math.min(240_000, attemptBudget)),
          ...(photos.length ? { references: photos } : {}),
        });
        await objects.put(key, clip, "video/mp4");
        return clip;
      } catch (error) {
        app.log.warn({ shot: shot.n, error: error instanceof ClipError ? error.detail ?? error.message : error }, "AI clip failed; keeping the still");
        if (error instanceof ClipError) await ticket.settle(0);
        counts.fallbacks += 1;
        return null;
      } finally {
        clearInterval(heartbeat);
      }
    };
  }

  /**
   * The clip's prompt, written by the prompt model when there is one. It reads the whole script, the business and its casting direction,
   * and looks at this shot's still (the clip's first frame), the next shot's still (where the story goes) and the owner's photos.
   */
  async function motionVisual(
    sb: Storyboard, shot: Storyboard["shots"][number], timeLeft: () => number,
    seen: { job: RenderJob; stills: Map<number, Still>; owner?: Still[] },
  ): Promise<string> {
    if (!o.writePrompt) return shot.visual;
    const budget = Math.min(MAX_PROMPT_MS, timeLeft() - MIN_ATTEMPT_MS);
    if (budget <= 0) throw new Error("The video prompt ran out of time.");
    const order = [...sb.shots].sort((a, b) => a.n - b.n);
    const next = order[order.findIndex((s) => s.n === shot.n) + 1];
    const opening = seen.stills.get(shot.n);
    const following = next && seen.stills.get(next.n);
    const shop = await o.shop?.(seen.job.projectId, sb.profileId).catch(() => ({})) ?? {};
    return o.writePrompt("video", { ...shot, ...sceneLink(sb, shot.n) }, AbortSignal.timeout(budget), {
      reel: reelBrief(sb), ...shop, owner: seen.owner ?? [],
      frames: [
        ...(opening ? [{ role: "opening" as const, shot: shot.n, image: opening }] : []),
        ...(next && following ? [{ role: "next" as const, shot: next.n, image: following }] : []),
      ],
    });
  }

  async function runJob(job: RenderJob, sb: Storyboard, t: Required<RenderTools>) {
    const counts = { fallbacks: 0 };
    const mediaDeadline = Date.now() + MEDIA_BUDGET_MS;
    const timeLeft = () => mediaDeadline - Date.now();
    try {
      if (!(await o.renders.start(job.id))) return;
      const stills = new Map<number, Still>();
      for (const shot of sb.shots) {
        const image = await o.images.get({ projectId: job.projectId, storyboardId: sb.id, shot: shot.n });
        if (!image) throw new RenderError(`Shot ${shot.n} has no image.`);
        stills.set(shot.n, image);
      }
      // music and motion: generated before assembly, each optional and bounded by a timeout
      let music: RenderInput["music"];
      if (o.media?.music && timeLeft() >= MIN_ATTEMPT_MS) {
        await o.renders.progress(job.id, "Composing the music", 2);
        const brief = musicBrief(sb);
        const track = await o.media.music.compose(brief.prompt, AbortSignal.timeout(Math.min(90_000, timeLeft()))).catch((e: Error) => (app.log.warn(e, "Reel music skipped"), undefined));
        if (track) music = { bytes: track.bytes, grid: gridFromBpm(brief.bpm, brief.seconds, { dropBar: brief.dropBar }) };
      }
      const clips = new Map<number, { bytes: Buffer }>();
      // `motion` (every shot, capped, cached) replaces this lighter hook-and-proof motion: a shot is never animated, or paid for, twice.
      if (o.media?.video && !o.motion && (o.media.motionShots ?? 0) > 0) {
        const order = [...sb.shots].sort((a, b) => rank(a.beat) - rank(b.beat)).slice(0, o.media.motionShots);
        const owner = await o.references?.(job.projectId, sb.profileId).catch(() => []);
        for (const [i, shot] of order.entries()) {
          if (timeLeft() < MIN_ATTEMPT_MS) break;
          await o.renders.progress(job.id, `Animating shot ${shot.n}`, 2 + Math.round(((i + 1) / order.length) * 3));
          try {
            const visual = await motionVisual(sb, shot, timeLeft, { job, stills, owner });
            const clip = await o.media.video.animate(shotPrompt({ ...shot, visual }, sceneLink(sb, shot.n)), stills.get(shot.n), AbortSignal.timeout(Math.min(120_000, timeLeft())));
            if (clip) clips.set(shot.n, { bytes: clip.bytes });
          } catch (error) {
            app.log.warn(error, "Shot animation skipped");
          }
        }
      }
      let silentShots = 0;
      const result = await (o.renderer ?? renderReel)({
        board: sb, stills, ffmpeg: t.ffmpeg, fontsDir: t.fontsDir, music, clips, clip: clipMaker(job, sb, counts, timeLeft, stills),
        clipSpeaks: o.motion?.nativeVoice,
        async voice(text, language) {
          const voice = await o.speak?.(text, language).catch(() => {
            throw new RenderError("The voice-over provider failed. Try rendering again.");
          });
          if (voice) {
            if (!voice.bytes.length) throw new RenderError("The provider returned an empty voice-over. Try rendering again.");
            return voice;
          }
          if (o.silentVoice) {
            silentShots += 1;
            return null;
          }
          throw new RenderError("Voice-over needs the AI (a Sarvam key, or the Scout cloud), and it isn’t available right now.");
        },
        onProgress: (step, percent) => o.renders.progress(job.id, step, percent),
      });
      const prefix = `reels/${encodeURIComponent(job.projectId)}/${encodeURIComponent(sb.id)}/${job.id}`;
      const objects = o.objects!;
      const reelKey = `${prefix}/reel.mp4`;
      const posterKey = `${prefix}/poster.jpg`;
      await objects.put(reelKey, result.reel, "video/mp4");
      await objects.put(posterKey, result.poster, "image/jpeg");
      const published = await o.renders.complete(job.id, {
        reelKey, posterKey, durationSeconds: result.durationSeconds,
        note: [
          silentShots && `Replay: ${silentShots} of ${sb.shots.length} shots have silent narration.`,
          counts.fallbacks && `Done. ${counts.fallbacks} of ${sb.shots.length} shots stayed still images (the AI clip failed or there was no time left).`,
        ].filter(Boolean).join(" ") || undefined,
      });
      if (!published) {
        // Only delete on a definite rejection. A failed SQL response can hide a successful commit.
        const cleanup = await Promise.allSettled([objects.delete(reelKey), objects.delete(posterKey)]);
        if (cleanup.some(({ status }) => status === "rejected")) app.log.warn("Could not delete files from an interrupted render");
      }
    } catch (error) {
      if (!(error instanceof RenderError)) app.log.error(error, "Video render failed");
      await o.renders.fail(job.id, error instanceof RenderError ? error.message : "The video couldn’t be made. You can try again.").catch(() => undefined);
    }
  }

  app.get<{ Params: { id: string; storyboardId: string } }>(`${base}/render`, async (req, reply) => {
    const { found, key } = await board(req);
    return reply.header("Cache-Control", "private, no-store").send(await state(key, found));
  });

  app.post<{ Params: { id: string; storyboardId: string } }>(`${base}/approve`, async (req, reply) => {
    const { found, key } = await board(req);
    const release = await lockBoard(o.images, key);
    if (!release) return o.fail(409, "revision_conflict", "This reel is being changed. Try again in a moment.");
    try {
      const ready = new Set(await o.images.list(key));
      const missing = found.shots.filter(({ n }) => !ready.has(n)).map(({ n }) => n);
      if (missing.length) return o.fail(409, "revision_conflict", `Generate an image for every shot before approving. Missing: shot ${missing.join(", ")}.`);
      await o.renders.approve(key);
    } finally {
      await release();
    }
    return reply.header("Cache-Control", "private, no-store").send(await state(key, found));
  });

  app.post<{ Params: { id: string; storyboardId: string } }>(`${base}/render`, async (req, reply) => {
    const { found, key } = await board(req);
    if (!(await o.renders.approvedAt(key))) return o.fail(409, "revision_conflict", "Approve the storyboard first.");
    const t = await tools();
    if (!o.objects || !t.ffmpeg || !t.fontsDir) return o.fail(503, "provider_unavailable", "Video rendering isn’t set up on this server.");
    const latest = await settle(await o.renders.latest(key));
    if (latest && (latest.status === "queued" || latest.status === "running" || latest.status === "done")) return reply.send({ job: view(latest) });
    const admission = await o.renders.create(key, o.limits);
    if ("limit" in admission) {
      return o.fail(429, "budget_exceeded", admission.limit === "workspace"
        ? "You’ve used today’s video renders for this workspace. Try again tomorrow."
        : "Scout has made all of today’s videos. Try again tomorrow.");
    }
    const { job, created } = admission;
    if (created) {
      const work = runJob(job, found, { ffmpeg: t.ffmpeg, fontsDir: t.fontsDir });
      if (o.background) o.background(work);
      else void work;
    }
    return reply.status(created ? 202 : 200).send({ job: view(job) });
  });

  async function finished(req: FastifyRequest<{ Params: { id: string; storyboardId: string; jobId: string } }>) {
    const { key } = await board(req);
    const id = JobId.safeParse(req.params.jobId);
    const job = id.success ? await o.renders.get(key.projectId, id.data) : null;
    if (!job || job.storyboardId !== key.storyboardId) return o.fail(404, "not_found", "That video could not be found.");
    return job;
  }

  app.get<{ Params: { id: string; storyboardId: string; jobId: string } }>(`${base}/render/:jobId`, async (req, reply) => {
    const job = await settle(await finished(req));
    return reply.header("Cache-Control", "private, no-store").send({ job: view(job!) });
  });

  /** Links the browser can play and download directly. Null when the store cannot sign, and the page then fetches `/file/<name>`. */
  app.get<{ Params: { id: string; storyboardId: string; jobId: string } }>(`${base}/render/:jobId/links`, async (req, reply) => {
    const job = await finished(req);
    if (job.status !== "done" || !job.reelKey || !job.posterKey) return o.fail(409, "revision_conflict", "This video isn’t finished yet.");
    const sign = o.objects?.signedUrl?.bind(o.objects);
    const links = sign ? {
      reel: await sign(job.reelKey, LINK_SECONDS, { contentType: "video/mp4" }),
      download: await sign(job.reelKey, LINK_SECONDS, { contentType: "video/mp4", downloadAs: "scout-reel.mp4" }),
      poster: await sign(job.posterKey, LINK_SECONDS, { contentType: "image/jpeg" }),
    } : null;
    return reply.header("Cache-Control", "private, no-store").send({ links, durationSeconds: job.durationSeconds });
  });

  /** A link for the owner to send on WhatsApp (WA-01). Scout sends nothing itself: the owner's phone does, when they tap send. */
  app.post<{ Params: { id: string; storyboardId: string; jobId: string } }>(`${base}/render/:jobId/share`, async (req, reply) => {
    const job = await finished(req);
    if (job.status !== "done" || !job.reelKey) return o.fail(409, "revision_conflict", "This video isn’t finished yet.");
    if (!o.shareKey) return o.fail(503, "provider_unavailable", "Share links aren’t set up on this server.");
    const exp = Math.floor(Date.now() / 1000) + SHARE_SECONDS;
    return reply.header("Cache-Control", "private, no-store").send({ path: `/v1/reels?t=${signReelLink(o.shareKey, job.projectId, job.id, exp)}`, expiresAt: new Date(exp * 1000).toISOString() });
  });

  /**
   * A shared reel, opened from WhatsApp without signing in: a fresh short-lived link to the video, or its bytes when the store cannot sign.
   * The token rides in the query: it is longer than the router's 100-character limit on path parameters.
   */
  app.get<{ Querystring: { t?: string } }>("/v1/reels", async (req, reply) => {
    const token = typeof req.query.t === "string" ? req.query.t : "";
    const link = o.shareKey && token.length <= 400 ? readReelLink(o.shareKey, token) : null;
    const job = link ? await o.renders.get(link.projectId, link.jobId) : null;
    if (!job || job.status !== "done" || !job.reelKey) return o.fail(404, "not_found", "This reel link has expired or doesn’t exist. Ask for a new one.");
    reply.header("Cache-Control", "private, no-store").header("Referrer-Policy", "no-referrer");
    if (o.objects?.signedUrl) return reply.redirect(await o.objects.signedUrl(job.reelKey, LINK_SECONDS, { contentType: "video/mp4" }), 302);
    const bytes = await o.objects?.get(job.reelKey);
    if (!bytes) return o.fail(404, "not_found", "This reel link has expired or doesn’t exist. Ask for a new one.");
    return sendReelVideo(req, reply, bytes);
  });

  app.get<{ Params: { id: string; storyboardId: string; jobId: string; name: string } }>(`${base}/render/:jobId/file/:name`, async (req, reply) => {
    const job = await finished(req);
    const file = FILES[req.params.name as keyof typeof FILES];
    const key = file && job.status === "done" ? job[file.key] : null;
    const bytes = key ? await o.objects?.get(key) : null;
    if (!file || !bytes) return o.fail(404, "not_found", "That file could not be found.");
    return reply.header("Cache-Control", "private, no-store").header("X-Content-Type-Options", "nosniff").type(file.type).send(bytes);
  });
}

export function sendReelVideo(req: FastifyRequest, reply: FastifyReply, bytes: Buffer): FastifyReply {
  reply.header("X-Content-Type-Options", "nosniff").header("Accept-Ranges", "bytes").type("video/mp4");
  // This response has no validator to match If-Range. Ignore it and requests for multiple ranges.
  const range = req.method === "GET" && !req.headers["if-range"]
    ? /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range ?? "") : null;
  if (!range || (!range[1] && !range[2])) return reply.send(bytes);
  const length = bytes.length;
  const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]));
  const end = range[1] && range[2] ? Math.min(Number(range[2]), length - 1) : length - 1;
  if (start > end) return reply.code(416).header("Content-Range", `bytes */${length}`).send();
  return reply.code(206)
    .header("Content-Range", `bytes ${start}-${end}/${length}`)
    .send(bytes.subarray(start, end + 1));
}

const rank = (beat: Storyboard["shots"][number]["beat"]) => ({ hook: 0, proof: 1, product: 2, offer: 3, problem: 4, cta: 5 })[beat];
