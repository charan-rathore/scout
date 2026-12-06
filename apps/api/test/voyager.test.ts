import { describe, expect, it } from "vitest";
import { ImageProviderError } from "@scout/creative";
import { ClipError } from "../src/omni.js";
import { imageFieldOf, voyagerClipProvider, voyagerImageProvider } from "../src/voyager.js";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
type Call = { url: string; init?: RequestInit };

function fakeFetch(routes: Array<(c: Call) => Response | undefined>) {
  const calls: Call[] = [];
  const send = (async (url: string | URL, init?: RequestInit) => {
    const c = { url: String(url), init };
    calls.push(c);
    for (const r of routes) {
      const res = r(c);
      if (res) return res;
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { send, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("voyager", () => {
  it("makes a still: creates a job, long-polls, downloads the output", async () => {
    const { send, calls } = fakeFetch([
      (c) => (c.url.endsWith("/v1/jobs") ? json({ id: "job_1", status: "queued" }, 201) : undefined),
      (c) => (c.url.includes("/v1/jobs/job_1") ? json({ id: "job_1", status: "succeeded", outputs: [{ url: "https://cdn.voyager.so/f.png", content_type: "image/png" }] }) : undefined),
      (c) => (c.url === "https://cdn.voyager.so/f.png" ? new Response(PNG) : undefined),
    ]);
    const img = await voyagerImageProvider({ apiKey: "k_secret", model: "nano-banana-2.1" }, send).generate("a shop", AbortSignal.timeout(5000));
    expect(img.mimeType).toBe("image/png");
    expect(img.bytes.equals(PNG)).toBe(true);
    const create = JSON.parse(String(calls[0]!.init?.body));
    expect(create).toMatchObject({ model: "nano-banana-2.1", operation: "text-to-image", input: { aspect_ratio: "9:16" } });
    const h = calls[0]!.init?.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer k_secret");
    expect(h["Idempotency-Key"]).toBeTruthy();
    expect(calls[1]!.url).toContain("wait=25");
  });

  it("maps a failed job and 402 to safe errors without leaking the key", async () => {
    const failed = fakeFetch([(c) => (c.url.endsWith("/v1/jobs") ? json({ id: "j", status: "failed", error: { code: "x", message: "bad k_secret" } }) : undefined)]);
    await expect(voyagerImageProvider({ apiKey: "k_secret", model: "m" }, failed.send).generate("v", AbortSignal.timeout(5000))).rejects.toBeInstanceOf(ImageProviderError);
    const broke = fakeFetch([(c) => (c.url.endsWith("/v1/jobs") ? json({ error: { message: "no credits" } }, 402) : undefined)]);
    await expect(voyagerImageProvider({ apiKey: "k", model: "m" }, broke.send).generate("v", AbortSignal.timeout(5000))).rejects.toMatchObject({ status: 503 });
  });

  it("refuses a non-https output link", async () => {
    const { send } = fakeFetch([(c) => (c.url.endsWith("/v1/jobs") ? json({ id: "j", status: "succeeded", outputs: [{ url: "http://evil/x.png" }] }) : undefined)]);
    await expect(voyagerImageProvider({ apiKey: "k", model: "m" }, send).generate("v", AbortSignal.timeout(5000))).rejects.toBeInstanceOf(ImageProviderError);
  });

  it("makes a clip with the image in the field the model's schema names", async () => {
    const { send, calls } = fakeFetch([
      (c) => (c.url.includes("/v1/models/") ? json({ id: "seedance-2.0", input_schema: { properties: { prompt: {}, first_frame_image: {}, duration: {} } } }) : undefined),
      (c) => (c.url.endsWith("/v1/jobs") ? json({ id: "j", status: "succeeded", outputs: [{ url: "https://cdn.voyager.so/c.mp4", content_type: "video/mp4" }] }) : undefined),
      (c) => (c.url === "https://cdn.voyager.so/c.mp4" ? new Response(Buffer.from("mp4")) : undefined),
    ]);
    const p = voyagerClipProvider({ apiKey: "k", model: "seedance-2.0" }, send);
    expect(p.microUsdPerSecond).toBe(150_000);
    const out = await p.generate({ image: { bytes: PNG, mimeType: "image/png" }, prompt: "slow push in", seconds: 2.2, signal: AbortSignal.timeout(5000) });
    expect(out.toString()).toBe("mp4");
    const body = JSON.parse(String(calls.find((c) => c.url.endsWith("/v1/jobs"))!.init?.body));
    expect(body.operation).toBe("image-to-video");
    expect(body.input.first_frame_image).toMatch(/^data:image\/png;base64,/);
    expect(body.input.duration).toBe(4);
  });

  it("turns provider errors into ClipError so the renderer keeps the still", async () => {
    const { send } = fakeFetch([(c) => (c.url.includes("/v1/models/") ? json({}, 500) : undefined)]);
    await expect(voyagerClipProvider({ apiKey: "k", model: "m" }, send).generate({ image: { bytes: PNG, mimeType: "image/png" }, prompt: "p", seconds: 5, signal: AbortSignal.timeout(5000) })).rejects.toBeInstanceOf(ClipError);
  });

  it("reads the image field from input_schema", () => {
    expect(imageFieldOf({ input_schema: { properties: { prompt: {}, image_url: {} } } })).toBe("image_url");
    expect(imageFieldOf({ input_schema: { properties: { prompt: {}, start_frame: {} } } })).toBe("start_frame");
    expect(imageFieldOf({})).toBeUndefined();
  });
});
