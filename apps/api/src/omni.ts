/**
 * Image-to-video with Gemini Omni (`gemini-omni-1.2-flash`) through the Gemini Interactions API. One call turns one still into a short
 * vertical clip. Omni always adds native audio, which the renderer throws away in favour of Scout's own voice-over.
 * Docs: https://ai.google.dev/gemini-api/docs/omni (checked 2026-11-30). The REST response shape was read from the docs and then
 * confirmed with one real 3-second call; the parser still looks for the video wherever it sits, so a small shape change does not break it.
 */

const BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Micro-USD per second of output, from the model page's token prices (5,792 video tokens per 720p second at $12 per million). */
export const OMNI_MICRO_USD_PER_SECOND = { "360p": 23_000, "720p": 70_000, "1080p": 104_000 } as const;
export type OmniResolution = keyof typeof OMNI_MICRO_USD_PER_SECOND;
/** Omni accepts whole seconds from 3 to 15. */
export const clipSeconds = (needed: number) => Math.min(15, Math.max(3, Math.ceil(needed)));

export interface ClipRequest {
  image: { bytes: Buffer; mimeType: string };
  prompt: string;
  seconds: number;
  signal: AbortSignal;
  /** The owner's own photos of the business, for the clip to stay true to. `image` is still the opening frame. */
  references?: Array<{ bytes: Buffer; mimeType: string }>;
}
export interface ClipProvider {
  readonly microUsdPerSecond: number;
  generate(request: ClipRequest): Promise<Buffer>;
}

/** A clip that could not be made. `message` is safe to show; the provider's own text only goes to the logs. */
export class ClipError extends Error {
  constructor(message: string, readonly detail?: string) {
    super(message);
  }
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;

/** The first `{type: "video", data|uri}` anywhere in the response. */
function findVideo(value: unknown): { data?: string; uri?: string } | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findVideo(item);
      if (found) return found;
    }
  } else if (isObject(value)) {
    if (value.type === "video" && (typeof value.data === "string" || typeof value.uri === "string")) {
      return { data: typeof value.data === "string" ? value.data : undefined, uri: typeof value.uri === "string" ? value.uri : undefined };
    }
    for (const child of Object.values(value)) {
      const found = findVideo(child);
      if (found) return found;
    }
  }
  return undefined;
}

export function omniClipProvider(o: { apiKey: string; model: string; resolution: OmniResolution; pollMs?: number }, send: typeof fetch = fetch): ClipProvider {
  const headers = { "x-goog-api-key": o.apiKey };

  /** A returned `uri` points at a file that is ready once its state is ACTIVE. */
  async function download(uri: string, signal: AbortSignal) {
    if (!uri.startsWith(`${BASE}/files/`)) throw new ClipError("The video service returned an unexpected link.", uri.slice(0, 80));
    const id = /\/files\/([^:/?]+)/.exec(uri)?.[1];
    for (let attempt = 0; id && attempt < 20; attempt += 1) {
      const state = await send(`${BASE}/files/${id}`, { headers, signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!isObject(state) || state.state === "ACTIVE") break;
      if (state.state === "FAILED") throw new ClipError("The video service couldn’t finish this clip.");
      await new Promise((resolve) => setTimeout(resolve, o.pollMs ?? 3000));
    }
    const res = await send(uri.includes("alt=media") ? uri : `${uri}${uri.includes("?") ? "&" : "?"}alt=media`, { headers, signal, redirect: "follow" });
    if (!res.ok) throw new ClipError("Scout couldn’t download a finished clip.", `HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  return {
    microUsdPerSecond: OMNI_MICRO_USD_PER_SECOND[o.resolution],
    async generate({ image, prompt, seconds, signal, references = [] }) {
      const picture = ({ bytes, mimeType }: { bytes: Buffer; mimeType: string }) => ({ type: "image", data: bytes.toString("base64"), mime_type: mimeType });
      const res = await send(`${BASE}/interactions`, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json" }, signal,
        body: JSON.stringify({
          model: o.model,
          input: [...[image, ...references].map(picture), { type: "text", text: prompt }],
          response_format: { type: "video", aspect_ratio: "9:16", resolution: o.resolution, duration: `${seconds}s`, delivery: "uri" },
          // The `image_to_video` task allows one picture only. With references the prompt says what each picture is for.
          ...(references.length ? {} : { generation_config: { video_config: { task: "image_to_video" } } }),
        }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        const detail = isObject(body) && isObject(body.error) && typeof body.error.message === "string" ? body.error.message : "";
        throw new ClipError(res.status === 429 ? "The video service is busy. Try again in a minute." : "The video service couldn’t make this clip.", `HTTP ${res.status} ${detail.replaceAll(o.apiKey, "***").slice(0, 300)}`);
      }
      const video = findVideo(body);
      if (!video) throw new ClipError("The video service returned no clip for this shot.", JSON.stringify(body).replaceAll(o.apiKey, "***").slice(0, 300));
      return video.data ? Buffer.from(video.data, "base64") : download(video.uri!, signal);
    },
  };
}
