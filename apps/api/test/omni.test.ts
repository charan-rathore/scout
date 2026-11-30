import { describe, expect, it, vi } from "vitest";
import { ClipError, OMNI_MICRO_USD_PER_SECOND, clipSeconds, omniClipProvider } from "../src/omni.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";
const image = { bytes: Buffer.from("fake-png-bytes"), mimeType: "image/png" };
const request = () => ({ image, prompt: "Animate this. No text.", seconds: 4, signal: AbortSignal.timeout(5000) });
const provider = (send: typeof fetch, resolution: "360p" | "720p" = "360p") => omniClipProvider({ apiKey: "AIza-secret-key", model: "gemini-omni-1.2-flash", resolution, pollMs: 1 }, send);
const reply = (body: unknown, status = 200) => Response.json(body, { status });
const uriAnswer = (id = "abc") => ({
  id: "interaction-1", status: "completed",
  steps: [{ type: "thought", signature: "x" }, { type: "model_output", content: [{ type: "video", mime_type: "video/mp4", uri: `${BASE}/files/${id}:download?alt=media` }] }],
});

describe("Gemini Omni image-to-video", () => {
  it("asks for a vertical clip from the still, waits for the file to be ready, then downloads it", async () => {
    const seen: string[] = [];
    let polls = 0;
    const send = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      seen.push(`${init?.method ?? "GET"} ${new URL(target).pathname}`);
      expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIza-secret-key");
      expect(target).not.toContain("AIza");
      if (target === `${BASE}/interactions`) {
        expect(JSON.parse(String(init?.body))).toEqual({
          model: "gemini-omni-1.2-flash",
          input: [{ type: "image", data: image.bytes.toString("base64"), mime_type: "image/png" }, { type: "text", text: "Animate this. No text." }],
          response_format: { type: "video", aspect_ratio: "9:16", resolution: "360p", duration: "4s", delivery: "uri" },
          generation_config: { video_config: { task: "image_to_video" } },
        });
        return reply(uriAnswer());
      }
      if (target === `${BASE}/files/abc`) return reply({ state: (polls += 1) < 2 ? "PROCESSING" : "ACTIVE" });
      expect(target).toBe(`${BASE}/files/abc:download?alt=media`);
      return new Response(Buffer.from("the-mp4"));
    }) as unknown as typeof fetch;
    expect((await provider(send).generate(request())).toString()).toBe("the-mp4");
    expect(seen).toEqual(["POST /v1beta/interactions", "GET /v1beta/files/abc", "GET /v1beta/files/abc", "GET /v1beta/files/abc:download"]);
  });

  it("also accepts the video inline as base64", async () => {
    const send = (async () => reply({ steps: [{ content: [{ type: "video", mime_type: "video/mp4", data: Buffer.from("inline-mp4").toString("base64") }] }] })) as unknown as typeof fetch;
    expect((await provider(send).generate(request())).toString()).toBe("inline-mp4");
  });

  it("explains failures in plain words and keeps the provider's text and the key out of the message", async () => {
    const fail = (send: typeof fetch) => provider(send).generate(request()).then(() => { throw new Error("expected a failure"); }, (error: ClipError) => error);
    const busy = await fail((async () => reply({ error: { message: "quota" } }, 429)) as unknown as typeof fetch);
    expect(busy).toBeInstanceOf(ClipError);
    expect(busy.message).toBe("The video service is busy. Try again in a minute.");
    const blocked = await fail((async () => reply({ error: { message: "blocked for key AIza-secret-key" } }, 400)) as unknown as typeof fetch);
    expect(blocked.message).toBe("The video service couldn’t make this clip.");
    expect(blocked.detail).toBe("HTTP 400 blocked for key ***");
    const empty = await fail((async () => reply({ steps: [{ type: "thought" }] })) as unknown as typeof fetch);
    expect(empty.message).toMatch(/returned no clip/);
    const foreign = await fail((async () => reply({ steps: [{ content: [{ type: "video", uri: "https://evil.example/files/abc" }] }] })) as unknown as typeof fetch);
    expect(foreign.message).toMatch(/unexpected link/);
    const failed = await fail((async (url: string | URL | Request) => String(url).endsWith("/interactions") ? reply(uriAnswer()) : reply({ state: "FAILED" })) as unknown as typeof fetch);
    expect(failed.message).toMatch(/couldn’t finish this clip/);
  });

  it("knows the price per second and keeps clip lengths inside what Omni accepts", () => {
    expect(provider((async () => reply({})) as unknown as typeof fetch, "720p").microUsdPerSecond).toBe(OMNI_MICRO_USD_PER_SECOND["720p"]);
    expect(OMNI_MICRO_USD_PER_SECOND).toEqual({ "360p": 23_000, "720p": 70_000, "1080p": 104_000 });
    expect([2.2, 3, 3.01, 9.4, 20].map(clipSeconds)).toEqual([3, 3, 4, 10, 15]);
  });
});
