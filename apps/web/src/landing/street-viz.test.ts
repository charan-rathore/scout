import { describe, expect, it } from "vitest";
import { applyStep, barWidth, doneFraction, emptyProgress, offsetMetres, reviewBars, shortCount } from "./street-viz";
import { readNdjson } from "../lib/api";

describe("live street progress", () => {
  it("folds streamed steps into what the owner sees", () => {
    let p = emptyProgress();
    p = applyStep(p, { type: "step", step: "locate", state: "start" });
    expect(p.steps[0]!.state).toBe("running");
    p = applyStep(p, { type: "step", step: "locate", state: "done", at: 2600, shop: { title: "Ajanta Sweets" } });
    p = applyStep(p, { type: "step", step: "ads", state: "skip", detail: "Ads were not checked" });
    expect(p.shop?.title).toBe("Ajanta Sweets");
    expect(p.steps[0]).toMatchObject({ state: "done", at: 2600 });
    expect(doneFraction(p)).toBe(0.5);
  });

  it("reads NDJSON split across chunks", async () => {
    const enc = new TextEncoder();
    const parts = ['{"a":1}\n{"b"', ':2}\n', '{"c":3}'];
    const body = new ReadableStream<Uint8Array>({ start(c) { parts.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
    const got: unknown[] = [];
    await readNdjson(body, (v) => got.push(v));
    expect(got).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });

  it("reads server-sent events too (the stream's format on Vercel)", async () => {
    const enc = new TextEncoder();
    const parts = ['data: {"a":1}\n\n: ping\n\ndata: {"b"', ':2}\n\n', 'data: {"c":3}'];
    const body = new ReadableStream<Uint8Array>({ start(c) { parts.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } });
    const got: unknown[] = [];
    await readNdjson(body, (v) => got.push(v));
    expect(got).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });
});

describe("street charts", () => {
  it("places a rival 1 km north and roughly 1 km east", () => {
    const n = offsetMetres({ lat: 28.364, lng: 79.43 }, { lat: 28.373, lng: 79.43 });
    expect(n.dy).toBeGreaterThan(990);
    expect(n.dy).toBeLessThan(1010);
    const e = offsetMetres({ lat: 28.364, lng: 79.43 }, { lat: 28.364, lng: 79.4402 });
    expect(e.dx).toBeGreaterThan(990);
    expect(e.dx).toBeLessThan(1010);
  });

  it("keeps the shop among the bars and drops unrated rivals", () => {
    const bars = reviewBars({
      shop: { title: "Me", rating: { value: 4.7, count: 36 } },
      rivals: [{ title: "Big", rating: { value: 4.2, count: 59182 } }, { title: "Unrated" }, ...Array.from({ length: 9 }, (_, i) => ({ title: `R${i}`, rating: { value: 4, count: 100 + i } }))],
    });
    expect(bars.find((b) => b.self)?.title).toBe("Me");
    expect(bars.some((b) => b.title === "Unrated")).toBe(false);
    expect(bars[0]!.title).toBe("Big");
    expect(barWidth(36, 59182)).toBeGreaterThan(0.02);
    expect(shortCount(18465)).toBe("18k");
    expect(shortCount(2869)).toBe("2.9k");
  });
});

describe("what customers say, as actions", () => {
  it("sorts review themes separately from menu and listed products", async () => {
    const { customerView, langOfSpeech } = await import("./street-viz");
    const v = customerView({
      phrases: [
        { phrase: "kaju katli", reviews: 3, tone: "praise", example: "Kaju katli is a must." },
        { phrase: "fresh", reviews: 3, tone: "praise", example: "Always fresh." },
        { phrase: "quality", reviews: 4, tone: "complaint", example: "Quality bad." },
        { phrase: "milk badam", reviews: 2, tone: "neutral", example: "Milk badam." },
        { phrase: "crowded", reviews: 2, tone: "praise", example: "Popular but crowded." },
      ],
      web: { mentions: [], onListings: [], onSocial: [], source: "Tavily", products: ["Gulab Jamun", "Kaju Katli", "  sambar  vada  "], menu: [{ item: "Sambar vada", price: "₹95", source: "zomato.com" }] },
    } as never);
    expect(v.love.map((x) => x.phrase)).toEqual(["kaju katli", "fresh", "crowded"]);
    expect(v.fix.map((x) => x.phrase)).toEqual(["quality"]);
    expect(v.catalogue).toEqual([
      { item: "Sambar vada", source: "menu", price: "₹95" },
      { item: "Gulab Jamun", source: "listing" },
      { item: "Kaju Katli", source: "listing" },
    ]);
    expect(customerView({ phrases: [{ phrase: "crowded", reviews: 2, tone: "neutral", example: "Usually crowded." }] }).catalogue).toEqual([]);

    expect(langOfSpeech("मेरी दुकान")).toBe("hi");
    expect(langOfSpeech("meri dukaan")).toBe("en");
  });
});

it("keeps a completed listing when an old start or duplicate finish arrives", () => {
  const done = applyStep(emptyProgress(), { type: "step", step: "locate", state: "done", shop: { title: "Here" } });
  for (const state of ["start", "done", "skip"] as const)
    expect(applyStep(done, { type: "step", step: "locate", state, shop: { title: "Elsewhere" } })).toBe(done);
});
