export type ImageMime = "image/png" | "image/jpeg" | "image/webp";

export interface GeneratedImage {
  mimeType: ImageMime;
  bytes: Buffer;
}

export interface ImageProvider {
  generate(visual: string, signal: AbortSignal): Promise<GeneratedImage>;
}

export class ImageProviderError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

type GeminiOutput = {
  candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { mimeType?: unknown; data?: unknown } }> } }>;
};

const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MODEL = "gemini-3.1-flash-image";

export function geminiImageProvider(key: string, fetchImpl: typeof fetch = fetch): ImageProvider {
  return {
    async generate(visual, signal) {
      const prompt = [
        "Create a single vertical still for an original small-business advert. Use realistic editorial product photography, with soft lighting and room for captions.",
        "Use the visual direction below for the composition only. Do not add text, logos, invented packaging, or competitor branding.",
        visual,
      ].join("\n");
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ["IMAGE"],
            candidateCount: 1,
            imageConfig: { aspectRatio: "9:16", imageSize: "1K" },
          },
        }),
        redirect: "error",
        signal,
      });
      if (res.status === 429) throw new ImageProviderError(429, "Gemini's image quota is busy. Try again later.");
      if (res.status === 402) throw new ImageProviderError(503, "The configured Gemini project needs image-generation credit.");
      if (!res.ok) throw new ImageProviderError(502, "Gemini could not generate this shot.");
      const body = (await res.json()) as GeminiOutput | null;
      for (const part of body?.candidates?.[0]?.content?.parts ?? []) {
        const { mimeType, data } = part.inlineData ?? {};
        if (mimeType !== "image/png" && mimeType !== "image/jpeg" && mimeType !== "image/webp") continue;
        if (typeof data !== "string" || data.length > MAX_IMAGE_BYTES * 4 / 3 + 4) continue;
        const bytes = Buffer.from(data, "base64");
        if (bytes.length && bytes.length <= MAX_IMAGE_BYTES) return { mimeType, bytes };
      }
      throw new ImageProviderError(502, "Gemini did not return a usable image for this shot.");
    },
  };
}
