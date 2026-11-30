/**
 * Music and motion providers for reels, on the Gemini API's Interactions endpoint.
 *
 *  - Music: Lyria 3 Clip (`lyria-3-clip-preview`), a 30-second 44.1 kHz stereo track from a text
 *    prompt; tempo and structure are written into the prompt (see reel-plan.ts musicBrief).
 *  - Motion: Gemini Omni Flash (`gemini-omni-1.1-flash`), a short video with sound from text, or
 *    from a still plus text (image-to-video), in 9:16. It replaces the Veo 3.1 preview models,
 *    which Google shut down in the Gemini API on 22 Oct 2026.
 *
 * Both answer with base64 media inside the interaction's output steps. The parsing is deliberately
 * tolerant (it looks for the first audio or video block anywhere in the response) because these
 * endpoints are new; the request shapes follow ai.google.dev/gemini-api/docs/music-generation and
 * /omni as of 30 Nov 2026 and have not yet been run against a funded key.
 */

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
export const MUSIC_MODEL = "lyria-3-clip-preview";
export const VIDEO_MODEL = "gemini-omni-1.1-flash";
const MAX_AUDIO = 12 * 1024 * 1024;
const MAX_VIDEO = 40 * 1024 * 1024;

export class MediaProviderError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export interface GeneratedMedia {
  mimeType: string;
  bytes: Buffer;
}
export interface MusicProvider {
  compose(prompt: string, signal: AbortSignal): Promise<GeneratedMedia>;
}
export interface VideoProvider {
  animate(prompt: string, still: { bytes: Buffer; mimeType: string } | undefined, signal: AbortSignal): Promise<GeneratedMedia>;
}

/** Finds the first base64 media block of a kind anywhere in an interaction response. */
export function findMedia(body: unknown, kind: "audio" | "video"): { data: string; mimeType: string } | undefined {
  const seen = new Set<unknown>();
  const walk = (node: unknown, depth: number): { data: string; mimeType: string } | undefined => {
    if (!node || typeof node !== "object" || depth > 8 || seen.has(node)) return undefined;
    seen.add(node);
    const o = node as Record<string, unknown>;
    const mime = (o.mime_type ?? o.mimeType) as unknown;
    const type = o.type as unknown;
    if (typeof o.data === "string" && ((typeof mime === "string" && mime.startsWith(`${kind}/`)) || type === kind)) {
      return { data: o.data, mimeType: typeof mime === "string" ? mime : kind === "audio" ? "audio/mpeg" : "video/mp4" };
    }
    for (const key of [`output_${kind}`, "outputs", "steps", "content", "parts", "model_output", "output"]) {
      const v = o[key];
      const hit = Array.isArray(v) ? v.map((x) => walk(x, depth + 1)).find(Boolean) : walk(v, depth + 1);
      if (hit) return hit;
    }
    return undefined;
  };
  return walk(body, 0);
}

async function call(key: string, body: unknown, fetchImpl: typeof fetch, signal: AbortSignal, what: string) {
  const res = await fetchImpl(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify(body),
    redirect: "error",
    signal,
  });
  if (res.status === 429) throw new MediaProviderError(429, `Gemini's ${what} quota is busy. Try again later.`);
  if (res.status === 402 || res.status === 403) throw new MediaProviderError(503, `The configured Gemini project needs ${what} credit or access.`);
  if (!res.ok) throw new MediaProviderError(502, `Gemini could not generate the ${what} (HTTP ${res.status}).`);
  return (await res.json()) as unknown;
}

function decode(hit: { data: string; mimeType: string } | undefined, max: number, what: string): GeneratedMedia {
  if (!hit || hit.data.length > (max * 4) / 3 + 4) throw new MediaProviderError(502, `Gemini did not return usable ${what}.`);
  const bytes = Buffer.from(hit.data, "base64");
  if (!bytes.length || bytes.length > max) throw new MediaProviderError(502, `Gemini did not return usable ${what}.`);
  return { mimeType: hit.mimeType, bytes };
}

export function lyriaMusicProvider(key: string, fetchImpl: typeof fetch = fetch): MusicProvider {
  return {
    async compose(prompt, signal) {
      const body = await call(key, { model: MUSIC_MODEL, input: prompt }, fetchImpl, signal, "music");
      return decode(findMedia(body, "audio"), MAX_AUDIO, "music");
    },
  };
}

export function omniVideoProvider(key: string, fetchImpl: typeof fetch = fetch): VideoProvider {
  return {
    async animate(prompt, still, signal) {
      const input = still ? [{ type: "image", data: still.bytes.toString("base64"), mime_type: still.mimeType }, { type: "text", text: prompt }] : prompt;
      const body = await call(key, { model: VIDEO_MODEL, input, response_format: { type: "video", aspect_ratio: "9:16", resolution: "720p" } }, fetchImpl, signal, "video");
      return decode(findMedia(body, "video"), MAX_VIDEO, "video");
    },
  };
}
