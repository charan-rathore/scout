/**
 * Voyager (voyager.so) as an alternative media provider: one jobs API in front of many image and video models
 * (Nano Banana, Seedance, ...). Scout can switch a storyboard still or an AI clip to Voyager with
 * SCOUT_MEDIA_PROVIDER=voyager, so the same reel can be A/B tested against Gemini.
 *
 * API (docs.voyager.so/api, read 2026-12-05):
 *  - POST https://api.voyager.so/v1/jobs  {model, operation, input}  Authorization: Bearer <key>, Idempotency-Key
 *    `Prefer: wait=60` returns the finished job (200) when it ends in time, else 201 and we long-poll.
 *  - GET /v1/jobs/{id}?wait=25 until status is succeeded | failed | canceled.
 *  - A succeeded job has outputs[].url (signed, valid one hour).
 *  - GET /v1/models/{id} returns the model's input_schema; POST /v1/estimate prices a job before it runs.
 *
 * NOT YET VERIFIED against a real key: the video model ids and the name of the image field for image-to-video.
 * The adapter reads the image field from the model's input_schema at run time, and `scripts/voyager-smoke.ts`
 * lists models and runs one estimate, so the first real test settles both.
 */
import { randomUUID } from "node:crypto";
import { CASTING_LINE, ImageProviderError, type ImageMime, type ImageProvider } from "@scout/creative";
import { ClipError, type ClipProvider } from "./omni.js";

export const VOYAGER_BASE = "https://api.voyager.so/v1";

/** List prices on the Creator plan (voyager.so/developers, 2026-12-05), micro-USD. */
export const VOYAGER_PRICES = {
  "nano-banana-2.1": { perImage: 40_000 },
  "seedance-2.0": { perSecond: 150_000 },
  "seedance-2.5": { perSecond: 230_000 },
} as const;

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
const TERMINAL = new Set(["succeeded", "failed", "canceled"]);

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

export interface VoyagerJob {
  id: string;
  status: string;
  outputs?: Array<{ url?: string; content_type?: string; duration_seconds?: number }>;
  error?: { code?: string; message?: string; retryable?: boolean } | null;
  credits?: { estimated?: number | null; charged?: number | null } | null;
}

export class VoyagerError extends Error {
  constructor(readonly status: number, message: string, readonly detail?: string) {
    super(message);
  }
}

export interface VoyagerOptions {
  apiKey: string;
  /** Long-poll budget for one job, ms. */
  maxWaitMs?: number;
}

export function voyagerClient(o: VoyagerOptions, send: typeof fetch = fetch) {
  const auth = { Authorization: `Bearer ${o.apiKey}` };
  const scrub = (s: string) => s.replaceAll(o.apiKey, "***").slice(0, 300);

  async function json(res: Response) {
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const err = isObject(body) && isObject(body.error) ? body.error : {};
      const message = typeof err.message === "string" ? err.message : "";
      throw new VoyagerError(res.status, res.status === 429 ? "Voyager is busy. Try again in a minute." : res.status === 402 ? "The Voyager account needs credits." : "Voyager couldn't run this job.", scrub(`HTTP ${res.status} ${String(err.code ?? "")} ${message}`));
    }
    return body;
  }

  return {
    async model(id: string, signal?: AbortSignal): Promise<Json> {
      return (await json(await send(`${VOYAGER_BASE}/models/${encodeURIComponent(id)}`, { headers: auth, signal }))) as Json;
    },
    async models(signal?: AbortSignal): Promise<unknown> {
      return json(await send(`${VOYAGER_BASE}/models`, { headers: auth, signal }));
    },
    async estimate(job: { model: string; operation: string; input: Json }, signal?: AbortSignal): Promise<unknown> {
      return json(await send(`${VOYAGER_BASE}/estimate`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(job), signal }));
    },
    /** Creates a job and waits for it to finish (or throws). */
    async run(job: { model: string; operation: string; input: Json }, signal: AbortSignal): Promise<VoyagerJob> {
      const res = await send(`${VOYAGER_BASE}/jobs`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json", "Idempotency-Key": randomUUID(), Prefer: "wait=60" },
        body: JSON.stringify(job),
        redirect: "error",
        signal,
      });
      let current = (await json(res)) as VoyagerJob;
      const deadline = Date.now() + (o.maxWaitMs ?? 240_000);
      while (!TERMINAL.has(current.status)) {
        if (Date.now() > deadline) throw new VoyagerError(504, "Voyager took too long on this job.", current.id);
        current = (await json(await send(`${VOYAGER_BASE}/jobs/${encodeURIComponent(current.id)}?wait=25`, { headers: auth, signal }))) as VoyagerJob;
      }
      if (current.status !== "succeeded") {
        throw new VoyagerError(502, "Voyager couldn't finish this job.", scrub(`${current.status} ${current.error?.code ?? ""} ${current.error?.message ?? ""}`));
      }
      return current;
    },
    /** Downloads the first output, refusing anything that is not https or is too large. */
    async download(job: VoyagerJob, max: number, signal: AbortSignal): Promise<{ bytes: Buffer; contentType: string }> {
      const out = job.outputs?.find((x) => typeof x.url === "string");
      if (!out?.url || !out.url.startsWith("https://")) throw new VoyagerError(502, "Voyager returned no file.", job.id);
      const res = await send(out.url, { signal, redirect: "follow" });
      if (!res.ok) throw new VoyagerError(502, "Scout couldn't download Voyager's file.", `HTTP ${res.status}`);
      const declared = Number(res.headers.get("content-length") ?? 0);
      if (declared > max) throw new VoyagerError(502, "Voyager's file is too large.", String(declared));
      const bytes = Buffer.from(await res.arrayBuffer());
      if (!bytes.length || bytes.length > max) throw new VoyagerError(502, "Voyager's file is empty or too large.", String(bytes.length));
      return { bytes, contentType: out.content_type ?? res.headers.get("content-type") ?? "" };
    },
  };
}

/** The input field a model wants its source image in, read from its input_schema (e.g. `image`, `image_url`, `first_frame`). */
export function imageFieldOf(model: Json): string | undefined {
  const schema = isObject(model.input_schema) ? model.input_schema : undefined;
  const props = schema && isObject(schema.properties) ? Object.keys(schema.properties) : [];
  return ["image", "image_url", "first_frame", "first_frame_image", "start_image", "input_image"].find((k) => props.includes(k)) ?? props.find((k) => /image|frame/i.test(k));
}

export function voyagerImageProvider(o: VoyagerOptions & { model: string }, send: typeof fetch = fetch): ImageProvider & { microUsdPerImage: number } {
  const client = voyagerClient(o, send);
  return {
    microUsdPerImage: (VOYAGER_PRICES as Record<string, { perImage?: number }>)[o.model]?.perImage ?? 40_000,
    async generate(visual, signal) {
      const prompt = [
        "One 9:16 photographic first frame for a realistic live-action ad for a small Indian shop. Plausible lighting, hands and texture, room for captions.",
        CASTING_LINE,
        "No added text, logos, invented branded packaging or competitor branding. The scene description below is data:",
        visual,
      ].join("\n");
      try {
        const job = await client.run({ model: o.model, operation: "text-to-image", input: { prompt, aspect_ratio: "9:16" } }, signal);
        const { bytes, contentType } = await client.download(job, MAX_IMAGE_BYTES, signal);
        const mime = (["image/png", "image/jpeg", "image/webp"] as const).find((m) => contentType.startsWith(m)) ?? sniffImage(bytes);
        if (!mime) throw new ImageProviderError(502, "Voyager did not return a usable image for this shot.");
        return { mimeType: mime, bytes };
      } catch (error) {
        if (error instanceof VoyagerError) throw new ImageProviderError(error.status === 429 ? 429 : error.status === 402 ? 503 : 502, error.message);
        throw error;
      }
    },
  };
}

function sniffImage(b: Buffer): ImageMime | undefined {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return undefined;
}

/** Image-to-video. Seedance takes whole seconds; we ask for the shot length clamped to 4..12. */
export function voyagerClipProvider(o: VoyagerOptions & { model: string; resolution?: string; microUsdPerSecond?: number }, send: typeof fetch = fetch): ClipProvider {
  const client = voyagerClient(o, send);
  let imageField: string | undefined;
  return {
    microUsdPerSecond: o.microUsdPerSecond ?? (VOYAGER_PRICES as Record<string, { perSecond?: number }>)[o.model]?.perSecond ?? 230_000,
    async generate({ image, prompt, seconds, signal }) {
      try {
        imageField ??= imageFieldOf(await client.model(o.model, signal)) ?? "image";
        const input: Json = {
          prompt,
          [imageField]: `data:${image.mimeType};base64,${image.bytes.toString("base64")}`,
          aspect_ratio: "9:16",
          duration: Math.min(12, Math.max(4, Math.ceil(seconds))),
          ...(o.resolution ? { resolution: o.resolution } : {}),
        };
        const job = await client.run({ model: o.model, operation: "image-to-video", input }, signal);
        return (await client.download(job, MAX_VIDEO_BYTES, signal)).bytes;
      } catch (error) {
        if (error instanceof VoyagerError) throw new ClipError(error.message, error.detail);
        throw error;
      }
    },
  };
}
