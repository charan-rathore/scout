import { PGlite } from "@electric-sql/pglite";
import { Storyboard } from "@scout/contracts";
import { geminiImageProvider } from "@scout/creative";
import { ReplayProvider } from "@scout/research";
import { MemoryStore, Rewind, pgliteClient } from "@scout/rewind";
import { describe, expect, it, vi } from "vitest";
import { openAiPhotoPicker } from "../src/ai/openai-photos.js";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { SqlBusinessPhotos, photoId } from "../src/business-photos.js";
import { createMemorySpendGuard } from "../src/live-guard.js";
import { MemoryObjectStore } from "../src/object-store.js";
import { omniClipProvider } from "../src/omni.js";
import type { ProfileRepo } from "../src/profiles.js";
import { MemoryStoryboards } from "../src/storyboards.js";
import { imageLinks, isPublicAddress, publicGet, websitePhotos } from "../src/website-photos.js";

const jpeg = (label: string) => ({ mimeType: "image/jpeg" as const, bytes: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(label)]) });
const A = { "x-scout-project": "project-a" };
const profiles = {
  latest: async (projectId: string) => (projectId === "project-a" ? { id: "bp-1", website: "https://shop.example/" } : null),
} as unknown as ProfileRepo;
const base = () => ({
  rewind: new Rewind(new MemoryStore()), captures: new MemoryCaptures(), storeKind: "memory" as const,
  provider: new ReplayProvider({ origin: "synthetic", capturedAt: "", note: "", tasks: {} }), profiles,
});
type State = { photos: Array<{ id: string; source: string; reference: boolean }> };
const chosen = (state: State) => state.photos.filter((p) => p.reference).map((p) => p.id);

describe("business photos", () => {
  it("saves uploads, marks the picked ones as references and picks again when one is removed", async () => {
    const pick = vi.fn(async (photos: unknown[]) => (photos.length > 2 ? [2, 0] : [0]));
    const app = await buildApp({ ...base(), photoPicker: pick });
    try {
      const upload = (label: string, more?: boolean) => app.inject({
        method: "POST", url: "/v1/business/photos", headers: A, payload: { data: jpeg(label).bytes.toString("base64"), more },
      });
      await upload("one", true);
      await upload("two", true);
      expect(pick).not.toHaveBeenCalled();
      const state = (await upload("three")).json<State>();
      const [one, two, three] = ["one", "two", "three"].map((label) => photoId(jpeg(label).bytes));
      expect(state.photos.map((p) => p.id).sort()).toEqual([one, two, three].sort());
      expect(chosen(state)).toHaveLength(2);

      const removed = chosen(state)[0]!;
      const after = (await app.inject({ method: "DELETE", url: `/v1/business/photos/${removed}`, headers: A })).json<State>();
      expect(after.photos).toHaveLength(2);
      expect(chosen(after)).toHaveLength(1);

      const bytes = await app.inject({ method: "GET", url: `/v1/business/photos/${after.photos[0]!.id}`, headers: A });
      expect(bytes.headers["content-type"]).toBe("image/jpeg");
      // another workspace has no business here, so it cannot read these
      const other = await app.inject({ method: "GET", url: `/v1/business/photos/${after.photos[0]!.id}`, headers: { "x-scout-project": "project-b" } });
      expect(other.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it("counts a batch of uploads once against the visitor's limit, and never blocks removing", async () => {
    let allowed = 1;
    const check = vi.fn(async () => (allowed-- > 0 ? { ok: true as const } : { ok: false as const, reason: "minute" as const, retryAfterSeconds: 60 }));
    const app = await buildApp({ ...base(), runLimits: { check } as never });
    try {
      let state!: State;
      for (let i = 0; i < 8; i += 1) {
        const res = await app.inject({ method: "POST", url: "/v1/business/photos", headers: A, payload: { data: jpeg(String(i)).bytes.toString("base64"), more: i < 7 } });
        expect(res.statusCode).toBe(201);
        state = res.json<State>();
      }
      expect(check).toHaveBeenCalledTimes(1);
      const res = await app.inject({ method: "DELETE", url: `/v1/business/photos/${chosen(state)[0]}`, headers: A });
      expect(res.statusCode).toBe(200);
      expect(res.json<State>().photos).toHaveLength(7);
    } finally {
      await app.close();
    }
  });

  it("keeps the owner's own pick, even when more photos arrive", async () => {
    const pick = vi.fn(async () => [0]);
    const app = await buildApp({ ...base(), photoPicker: pick });
    try {
      const upload = (label: string) => app.inject({
        method: "POST", url: "/v1/business/photos", headers: A, payload: { data: jpeg(label).bytes.toString("base64") },
      });
      const choose = (ids: string[]) => app.inject({ method: "POST", url: "/v1/business/photos/references", headers: A, payload: { ids } });
      const [one, two, three, four] = ["one", "two", "three", "four"].map((label) => photoId(jpeg(label).bytes));
      for (const label of ["one", "two", "three"]) await upload(label);

      expect(chosen((await choose([two!, three!])).json<State>()).sort()).toEqual([two, three].sort());
      pick.mockClear();
      expect(chosen((await upload("four")).json<State>()).sort()).toEqual([two, three].sort());
      expect(pick).not.toHaveBeenCalled();

      expect((await choose([one!, two!, three!, four!])).statusCode).toBe(400);
      expect((await choose(["0".repeat(32)])).statusCode).toBe(404);

      // choosing nothing hands the choice back to Scout
      expect(chosen((await choose([])).json<State>())).toEqual([]);
      expect(chosen((await upload("five")).json<State>())).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("refuses files that are not photos", async () => {
    const app = await buildApp(base());
    try {
      // judged by the bytes, not a name or a type: an SVG, a PDF, a Word file, a zip and plain text all fail
      const fakes = ["<svg/>", "%PDF-1.7\n1 0 obj<<>>endobj", "PK\u0003\u0004word/document.xml", "PK\u0003\u0004", "just text, named photo.jpg"];
      for (const fake of fakes) {
        const res = await app.inject({ method: "POST", url: "/v1/business/photos", headers: A, payload: { data: Buffer.from(fake).toString("base64") } });
        expect(res.statusCode, fake).toBe(400);
      }
    } finally {
      await app.close();
    }
  });

  it("imports from the profile's website, and falls back to the first three when ranking fails", async () => {
    const websitePhotos = vi.fn(async () => ["a", "b", "c", "d"].map(jpeg));
    const app = await buildApp({ ...base(), websitePhotos, photoPicker: async () => { throw new Error("model down"); } });
    try {
      const res = await app.inject({ method: "POST", url: "/v1/business/photos/import", headers: A });
      expect(res.statusCode).toBe(200);
      expect(websitePhotos).toHaveBeenCalledWith("https://shop.example/", 10);
      expect(res.json<State>().photos.map((p) => p.source)).toEqual(Array(4).fill("website"));
      expect(chosen(res.json<State>())).toHaveLength(3);
    } finally {
      await app.close();
    }
  });

  it("looks on the website, Google Maps and Google Images at once, keeping at most ten from each", async () => {
    const photo = (label: string) => ({ mimeType: "image/jpeg" as const, bytes: Buffer.concat([jpeg(label).bytes, Buffer.alloc(6_000)]) });
    const links = (source: string) => Array.from({ length: 14 }, (_, i) => ({ url: `https://img.example/${source}-${i}.jpg` }));
    const placePhotos = vi.fn(async () => ({ images: links("maps"), costMicro: 0, callId: "m" }));
    const imageSearch = vi.fn(async () => ({
      // the first original is blocked, so its thumbnail is used
      images: [{ url: "https://img.example/blocked", thumbnail: "https://img.example/search-thumb.jpg" }], costMicro: 0, callId: "s",
    }));
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => (release = resolve));
    const websitePhotos = vi.fn(async () => { await waiting; return [photo("web")]; });
    const photoGet = vi.fn(async (url: string) => {
      if (url.endsWith("blocked")) throw new Error("HTTP 403");
      return { url, body: photo(url).bytes };
    });
    const background = vi.fn();
    const pick = vi.fn(async (_photos: unknown[], _context?: { business: string; from: string[] }) => [0]);
    const withListing = {
      latest: async () => ({ id: "bp-1", name: "Ajanta Sweets", location: { city: "Bareilly" }, website: "https://shop.example/",
        mapsUrl: "https://www.google.com/maps/place/?q=place_id:ChIJ_abc-1" }),
    } as unknown as ProfileRepo;
    const app = await buildApp({ ...base(), profiles: withListing, websitePhotos, photoGet, background, photoPicker: pick,
      onboardingTools: { placePhotos, imageSearch } as never });
    try {
      const first = app.inject({ method: "POST", url: "/v1/business/photos/import", headers: A }).then((res) => res);
      // Maps and search are saved while the website is still loading
      await vi.waitFor(async () => {
        const state = (await app.inject({ method: "GET", url: "/v1/business/photos", headers: A })).json<State>();
        expect(state.photos).toHaveLength(11);
      });
      const second = app.inject({ method: "POST", url: "/v1/business/photos/import", headers: A }).then((res) => res);
      await new Promise((resolve) => setTimeout(resolve, 20));
      release();
      const state = (await first).json<State>();
      expect((await second).json<State>()).toEqual(state);
      expect(websitePhotos).toHaveBeenCalledTimes(1); // a second request joins the first
      expect(background).toHaveBeenCalledTimes(1);
      expect(placePhotos).toHaveBeenCalledWith({ name: "Ajanta Sweets", city: "Bareilly", website: "https://shop.example/", placeId: "ChIJ_abc-1", cid: undefined });
      expect(imageSearch).toHaveBeenCalledWith("Ajanta Sweets Bareilly");
      const count = (source: string) => state.photos.filter((p) => p.source === source).length;
      expect([count("maps"), count("website"), count("search")]).toEqual([10, 1, 1]);
      expect(pick).toHaveBeenCalledTimes(1);
      const context = pick.mock.calls[0]![1]!;
      expect(context.business).toBe("Ajanta Sweets, Bareilly");
      expect(context.from[0]).toContain("Google Maps");
      expect(context.from.at(-1)).toContain("image search");
    } finally {
      await app.close();
    }
  });

  it("keeps what it found when one place fails, and saves setup's photos under their own names", async () => {
    const app = await buildApp({
      ...base(), websitePhotos: async () => [jpeg("web")],
      onboardingTools: { placePhotos: async () => { throw new Error("maps down"); } } as never,
    });
    try {
      const found = await app.inject({ method: "POST", url: "/v1/business/photos/import", headers: A });
      expect(found.json<State>().photos.map((p) => p.source)).toEqual(["website"]);
      const res = await app.inject({ method: "POST", url: "/v1/business/photos", headers: A, payload: { data: jpeg("front").bytes.toString("base64"), kind: "shopfront" } });
      const state = res.json<State>();
      expect(state.photos.map((p) => p.source)).toEqual(["website", "shopfront"]);
      expect(chosen(state)).toContain(photoId(jpeg("front").bytes));
    } finally {
      await app.close();
    }
  });

  it("hands the reference photos to the image model with each shot", async () => {
    const storyboards = new MemoryStoryboards();
    await storyboards.put(Storyboard.parse({
      id: "sb-1", projectId: "project-a", investigationId: "inv-1", revision: 1, profileId: "bp-1", title: "t", idea: "", language: "en-IN",
      createdAt: "2026-12-10T00:00:00Z", grounding: { verified: 0, dropped: 0 }, shots: [1, 2, 3].map((n) => ({ n, beat: "hook", seconds: 3, visual: "The sweet box", voiceover: "A line" })),
    }));
    const generate = vi.fn(async () => jpeg("still"));
    const app = await buildApp({ ...base(), storyboards, photoPicker: async () => [1], imageGeneration: { provider: { generate }, spend: createMemorySpendGuard(1_000_000) } });
    try {
      for (const [label, more] of [["shelf", true], ["box", false]] as const) {
        await app.inject({ method: "POST", url: "/v1/business/photos", headers: A, payload: { data: jpeg(label).bytes.toString("base64"), more } });
      }
      const res = await app.inject({ method: "POST", url: "/v1/investigations/inv-1/storyboards/sb-1/images/1", headers: A });
      expect(res.statusCode).toBe(201);
      expect(generate).toHaveBeenCalledWith("The sweet box", expect.any(AbortSignal), [jpeg("box")]);

      // Later shots also carry on from the frames already made: the first one, and the one just before.
      for (const shot of [2, 3]) await app.inject({ method: "POST", url: `/v1/investigations/inv-1/storyboards/sb-1/images/${shot}`, headers: A });
      expect(generate).toHaveBeenNthCalledWith(2, "The sweet box", expect.any(AbortSignal), [jpeg("box")], [jpeg("still")]);
      expect(generate).toHaveBeenNthCalledWith(3, "The sweet box", expect.any(AbortSignal), [jpeg("box")], [jpeg("still"), jpeg("still")]);
    } finally {
      await app.close();
    }
  });

  it("keeps photos and the chosen references in Postgres and object storage", async () => {
    const db = new PGlite();
    const objects = new MemoryObjectStore();
    const photos = new SqlBusinessPhotos(pgliteClient(db), objects);
    const key = { projectId: "project-a", profileId: "bp-1" };
    await photos.add(key, "upload", jpeg("one"));
    await photos.add(key, "upload", jpeg("one"));
    await photos.add(key, "website", jpeg("two"));
    const second = photoId(jpeg("two").bytes);
    await photos.setReferences(key, [second]);
    expect(await photos.list(key)).toHaveLength(2);
    expect((await photos.list(key)).filter((p) => p.reference).map((p) => p.id)).toEqual([second]);
    expect(await photos.get(key, second)).toEqual(jpeg("two"));
    await photos.setReferences(key, [second], true);
    expect((await photos.list(key)).filter((p) => p.pinned).map((p) => p.id)).toEqual([second]);
    expect(await photos.list({ ...key, profileId: "bp-2" })).toEqual([]);
    await photos.remove(key, second);
    expect(objects.objects.size).toBe(1);
    await db.close();
  });
});

describe("what the models are sent", () => {
  it("sends photos to the small OpenAI model as base64 and reads back at most three picks", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({ best: [2, 2, 9, 1, 3, 4] }) }] }],
    }));
    expect(await openAiPhotoPicker("test-key", send)(["a", "b", "c", "d"].map(jpeg))).toEqual([1, 0, 2]);
    const body = JSON.parse(String(send.mock.calls[0]?.[1]?.body));
    expect(body.model).toBe("gpt-6-luna");
    expect(body.input[1].content[1]).toMatchObject({ type: "input_image", image_url: `data:image/jpeg;base64,${jpeg("a").bytes.toString("base64")}` });
  });

  it("adds references to the Gemini image request", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/jpeg", data: jpeg("out").bytes.toString("base64") } }] } }],
    }));
    await geminiImageProvider("k", send).generate("A counter", new AbortController().signal, [jpeg("shop")]);
    const parts = JSON.parse(String(send.mock.calls[0]?.[1]?.body)).contents[0].parts;
    expect(parts[0].text).toContain("real photos of this business");
    expect(parts[1].inlineData.data).toBe(jpeg("shop").bytes.toString("base64"));
  });

  it("tells Gemini which attached images are earlier frames of the same ad", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/jpeg", data: jpeg("out").bytes.toString("base64") } }] } }],
    }));
    await geminiImageProvider("k", send).generate("A counter", new AbortController().signal, [jpeg("shop")], [jpeg("first")]);
    const parts = JSON.parse(String(send.mock.calls[0]?.[1]?.body)).contents[0].parts;
    expect(parts[0].text).toContain("earlier frame of this same ad");
    expect(parts.slice(1).map((p: { inlineData: { data: string } }) => p.inlineData.data)).toEqual([jpeg("shop"), jpeg("first")].map((i) => i.bytes.toString("base64")));
  });

  it("gives Omni the opening frame first, then the references, without the one-picture task", async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ output: [{ type: "video", data: Buffer.from("mp4").toString("base64") }] }));
    const provider = omniClipProvider({ apiKey: "k", model: "m", resolution: "720p" }, send);
    const request = { image: jpeg("frame"), prompt: "p", seconds: 4, signal: new AbortController().signal };
    await provider.generate({ ...request, references: [jpeg("shop")] });
    await provider.generate(request);
    const [withPhotos, without] = send.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
    expect(withPhotos.input.map((part: { data?: string; type: string }) => part.data ?? part.type))
      .toEqual([jpeg("frame").bytes.toString("base64"), jpeg("shop").bytes.toString("base64"), "text"]);
    expect(withPhotos.generation_config).toBeUndefined();
    expect(without.generation_config.video_config.task).toBe("image_to_video");
  });
});

describe("reading photos from a website", () => {
  it("only connects to public addresses", async () => {
    for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.1", "172.20.0.1", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
    expect(isPublicAddress("93.184.216.34")).toBe(true);
    expect(isPublicAddress("2606:4700::1111")).toBe(true);
    await expect(publicGet("https://127.0.0.1/", 10)).rejects.toThrow(/private|public/);
    // a public-looking name that resolves to this machine is stopped at connection time
    await expect(publicGet("https://localtest.me/", 10)).rejects.toThrow();
  });

  it("finds the share image and page images, and skips icons and tiny files", async () => {
    const html = `<meta property="og:image" content="/share.jpg"><img src="logo.svg"><img data-src="/lazy.jpg" src="data:image/gif;base64,x">
      <img srcset="/small.jpg 200w, /large.jpg 900w"><img src="/dot.jpg">`;
    expect(imageLinks(html, "https://shop.example/")).toEqual(
      ["https://shop.example/share.jpg", "https://shop.example/lazy.jpg", "https://shop.example/large.jpg", "https://shop.example/dot.jpg"]);
    const photo = (label: string) => Buffer.concat([jpeg(label).bytes, Buffer.alloc(20_000)]);
    const get = vi.fn(async (url: string) => ({ url, body: url.endsWith("/") ? Buffer.from(html) : url.endsWith("dot.jpg") ? jpeg("dot").bytes : photo(url) }));
    expect(await websitePhotos("https://shop.example/", 8, get)).toHaveLength(3);
  });
});
