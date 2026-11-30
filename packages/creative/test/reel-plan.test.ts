import { describe, expect, it } from "vitest";
import { beatTimes, detectBeats, findMedia, gridFromBpm, lyriaMusicProvider, musicBrief, omniVideoProvider, pickHook, planCuts, shotPrompt, MediaProviderError } from "../src/index.js";

const shot = (n: number, beat: "hook" | "problem" | "product" | "proof" | "offer" | "cta", claims: Array<{ text: string; quote: string; source?: "evidence" | "customer_voice" }> = [], onScreenText?: string) => ({
  n,
  beat,
  seconds: 4,
  visual: `Shot ${n}`,
  voiceover: "line",
  onScreenText,
  claims: claims.map((c) => ({ source: c.source ?? "customer_voice", ...c })),
});

describe("pickHook", () => {
  it("opens on a verified customer doubt, quoted, in at most seven words", () => {
    const h = pickHook({ title: "Kurtas", shots: [shot(1, "hook"), shot(2, "proof", [{ text: "Buyers doubt it is hand block", quote: "Colour ran in the first wash. Was it even hand block?" }])] });
    expect(h.spec.kind).toBe("doubt");
    expect(h.overlay).toBe("“Colour ran in the first wash. Was…”");
    expect(h.basis?.quote).toMatch(/hand block/);
  });
  it("uses a price only when a verified claim carries one", () => {
    const h = pickHook({ title: "Sunscreen", shots: [shot(1, "hook"), shot(2, "offer", [{ text: "Sold on Amazon.in", quote: "Kesari Skin SPF 50, ₹499", source: "evidence" }])] });
    expect(h.spec.kind).toBe("price");
    expect(h.overlay.startsWith("₹499")).toBe(true);
  });
  it("falls back to a POV opening with no facts on screen", () => {
    const h = pickHook({ title: "Morning chai at Masala & Co.", shots: [shot(1, "hook"), shot(2, "product")] });
    expect(h.spec.kind).toBe("pov");
    expect(h.basis).toBeUndefined();
  });
});

describe("planCuts", () => {
  const grid = gridFromBpm(120, 40, { dropBar: 3 }); // 0.5 s beats, 2 s bars, drop at 6 s
  it("ends the hook on the first bar line, cuts on beats, lands proof on the drop and ends on a bar", () => {
    const cuts = planCuts(
      [
        { n: 1, beat: "hook", need: 1.6 },
        { n: 2, beat: "problem", need: 2.7 },
        { n: 3, beat: "proof", need: 3.2 },
        { n: 4, beat: "offer", need: 4.1 },
        { n: 5, beat: "cta", need: 3 },
      ],
      grid,
    );
    expect(cuts[0]).toEqual({ n: 1, from: 0, to: 2 });
    expect(cuts[2]!.from).toBe(6); // the drop
    for (const c of cuts) expect((c.to * 2) % 1).toBe(0); // every cut on a beat
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]!.from).toBe(cuts[i - 1]!.to);
    for (const c of cuts) expect(c.to - c.from).toBeGreaterThan(0);
    const end = cuts[cuts.length - 1]!.to;
    expect(end).toBeGreaterThanOrEqual(30);
    expect(end % 2).toBe(0);
  });
  it("never cuts a voice-over short, and refuses a script that cannot fit", () => {
    const cuts = planCuts([{ n: 1, beat: "hook", need: 4.3 }, { n: 2, beat: "cta", need: 2 }], grid);
    expect(cuts[0]!.to).toBeGreaterThanOrEqual(4.3);
    expect(() => planCuts([{ n: 1, beat: "hook", need: 20 }, { n: 2, beat: "cta", need: 30 }], grid)).toThrow(/shorten/);
  });
});

describe("detectBeats", () => {
  it("finds the tempo and phase of a click track", () => {
    const sr = 22050, bpm = 100, dur = 12, offset = 0.25;
    const x = new Float32Array(sr * dur);
    for (let t = offset; t < dur; t += 60 / bpm) {
      const i0 = Math.floor(t * sr);
      for (let j = 0; j < 400 && i0 + j < x.length; j++) x[i0 + j] = Math.sin(j * 0.3) * Math.exp(-j / 80);
    }
    const g = detectBeats(x, sr);
    expect(Math.abs(g.bpm - bpm)).toBeLessThan(0.3);
    const period = 60 / bpm;
    const phaseErr = Math.abs(((g.offset - offset) % period + period * 1.5) % period - period / 2);
    expect(phaseErr).toBeLessThan(0.025);
    expect(beatTimes(g).length).toBeGreaterThan(15);
  });
});

describe("prompts", () => {
  it("writes the music structure as timestamps with the drop on the proof", () => {
    const m = musicBrief({ title: "x", language: "hi-IN", shots: [shot(1, "hook"), shot(2, "problem"), shot(3, "proof"), shot(4, "cta")] });
    expect(m.prompt).toMatch(/Instrumental only, no vocals/);
    expect(m.prompt).toMatch(/104 BPM/);
    expect(m.dropBar).toBe(3);
    expect(m.prompt).toMatch(/\[0:06 - /); // 3 bars at 104 BPM ≈ 6.9 s
  });
  it("puts the hook's first-frame rule on shot 1 and bans invented text", () => {
    const h = pickHook({ title: "x", shots: [shot(1, "hook")] });
    const p = shotPrompt({ n: 1, beat: "hook", visual: "Hands stamping indigo on cotton", seconds: 2 }, h);
    expect(p).toMatch(/First frame:/);
    expect(p).toMatch(/No on-screen text, no logos/);
    expect(shotPrompt({ n: 2, beat: "proof", visual: "v", seconds: 2 }, h)).not.toMatch(/First frame/);
  });
});

describe("media providers", () => {
  const ok = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
  it("finds audio and video anywhere in an interaction response", () => {
    expect(findMedia({ steps: [{ type: "model_output", content: [{ type: "audio", data: "AAA=" }] }] }, "audio")?.data).toBe("AAA=");
    expect(findMedia({ output_video: { data: "BBB=", mime_type: "video/mp4" } }, "video")?.mimeType).toBe("video/mp4");
    expect(findMedia({ steps: [] }, "video")).toBeUndefined();
  });
  it("sends the Lyria model and the prompt, and decodes the track", async () => {
    let sent: { url?: string; body?: Record<string, unknown> } = {};
    const f = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ steps: [{ content: [{ type: "audio", mime_type: "audio/mpeg", data: Buffer.from("ID3").toString("base64") }] }] }));
    }) as unknown as typeof fetch;
    const out = await lyriaMusicProvider("k", f).compose("a prompt", new AbortController().signal);
    expect(sent.url).toMatch(/v1beta\/interactions$/);
    expect(sent.body).toEqual({ model: "lyria-3-clip-preview", input: "a prompt" });
    expect(out.bytes.toString()).toBe("ID3");
  });
  it("asks Omni for 9:16 video, passes a still for image-to-video, and maps errors", async () => {
    let body: Record<string, unknown> = {};
    const f = (async (_: string, init: RequestInit) => {
      body = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ steps: [{ type: "model_output", mime_type: "video/mp4", data: Buffer.from("mp4").toString("base64") }] }));
    }) as unknown as typeof fetch;
    const v = await omniVideoProvider("k", f).animate("p", { bytes: Buffer.from("png"), mimeType: "image/png" }, new AbortController().signal);
    expect(v.mimeType).toBe("video/mp4");
    expect(body.response_format).toEqual({ type: "video", aspect_ratio: "9:16", resolution: "720p" });
    expect((body.input as Array<{ type: string }>).map((x) => x.type)).toEqual(["image", "text"]);
    const paywall = (async () => new Response("{}", { status: 402 })) as unknown as typeof fetch;
    await expect(omniVideoProvider("k", paywall).animate("p", undefined, new AbortController().signal)).rejects.toBeInstanceOf(MediaProviderError);
    await expect(lyriaMusicProvider("k", ok({ steps: [] })).compose("p", new AbortController().signal)).rejects.toThrow(/usable music/);
  });
});
