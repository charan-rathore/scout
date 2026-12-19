import { describe, expect, it } from "vitest";
import { factsFromSaid, memoryStore, mongoStore, type FactsCollection } from "../src/shop-memory.js";

describe("facts from what the owner says", () => {
  it("reads prices, timings, closed days, plans, things to avoid and what the shop sells", () => {
    expect(factsFromSaid("Kaju katli 900 rupaye kilo hai")).toEqual([expect.objectContaining({ kind: "price", text: "Kaju katli: ₹900 per kilo" })]);
    expect(factsFromSaid("Dukaan subah 9 baje khulti hai").map((f) => f.text)).toContain("opens at 9 (subah)");
    expect(factsFromSaid("Mangalvaar ko band rehta hai").map((f) => f.text)).toContain("closed on Mangalvaar");
    expect(factsFromSaid("Diwali pe gift box ka offer denge").map((f) => f.kind)).toContain("plan");
    expect(factsFromSaid("Discount nahi dikhana reel mein").map((f) => f.kind)).toContain("avoid");
    expect(factsFromSaid("Hum desi ghee ki mithai banate hain")).toContainEqual(expect.objectContaining({ kind: "product", text: "desi ghee ki mithai" }));
    expect(factsFromSaid("हम बेसन के लड्डू बनाते हैं")).toContainEqual(expect.objectContaining({ kind: "product", text: "बेसन के लड्डू" }));
  });
  it("stays quiet when nothing was stated", () => {
    expect(factsFromSaid("Is hafte kya promote karun?")).toEqual([]);
    expect(factsFromSaid("ok")).toEqual([]);
  });
});

describe("shop memory store", () => {
  it("keeps one fact per thing said, newest words win, and keeps shops apart", async () => {
    const m = memoryStore();
    await m.add("a", { kind: "price", text: "Kaju katli: ₹900 per kilo" });
    await m.add("a", { kind: "price", text: "kaju katli ₹900 per kilo" });
    await m.add("b", { kind: "note", text: "other shop" });
    expect((await m.list("a")).length).toBe(1);
    expect((await m.list("b")).map((f) => f.text)).toEqual(["other shop"]);
    const [f] = await m.list("a");
    expect(await m.remove("a", f!.id)).toBe(true);
    expect(await m.clear("b")).toBe(1);
  });
  it("drops an older transcript when the same Mongo fact is refreshed without speech", async () => {
    let stored: Record<string, unknown> = {};
    const coll: FactsCollection = {
      find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [stored] }) }) }),
      findOneAndUpdate: async (_q, update) => {
        stored = { ...stored, ...(update.$set as Record<string, unknown>) };
        for (const key of Object.keys(update.$unset ?? {})) delete stored[key];
        return null;
      },
      deleteOne: async () => ({ deletedCount: 0 }),
      deleteMany: async () => ({ deletedCount: 0 }),
    };
    const s = mongoStore(coll);
    await s.add("a", { kind: "note", text: "Keep regular hours", said: "Original voice note" });
    expect((await s.list("a"))[0]?.said).toBe("Original voice note");
    await s.add("a", { kind: "note", text: "Keep regular hours", said: "Newer voice note" });
    expect((await s.list("a"))[0]?.said).toBe("Newer voice note");
    const replacement = await s.add("a", { kind: "note", text: "Keep regular hours" });
    expect(await s.list("a")).toEqual([replacement]);
    expect((await s.list("a"))[0]).not.toHaveProperty("said");
  });
  it("upserts into MongoDB by workspace and fact, and lists newest first without Mongo fields", async () => {
    const calls: unknown[] = [];
    const coll: FactsCollection = {
      find: (q) => ({ sort: () => ({ limit: () => ({ toArray: async () => { calls.push(["find", q]); return [{ _id: "x", workspace: "a", key: "k", id: "1", kind: "note", text: "t", source: "owner", at: "2026" }]; } }) }) }),
      findOneAndUpdate: async (q, _u, o) => { calls.push(["upsert", q, o]); return null; },
      deleteOne: async () => ({ deletedCount: 1 }),
      deleteMany: async () => ({ deletedCount: 3 }),
    };
    const s = mongoStore(coll);
    await s.add("a", { kind: "plan", text: "Diwali gift box" });
    expect(calls[0]).toEqual(["upsert", { workspace: "a", key: "plan:diwali gift box" }, { upsert: true }]);
    expect(await s.list("a")).toEqual([{ id: "1", kind: "note", text: "t", source: "owner", at: "2026" }]);
    expect(await s.clear("a")).toBe(3);
  });
});

import { readFileSync } from "node:fs";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { buildApp, MemoryCaptures } from "../src/app.js";

describe("memory routes", () => {
  it("files what the owner said under their workspace only, lists it, forgets it", async () => {
    const fixture: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
    const store = memoryStore();
    const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(fixture), captures: new MemoryCaptures(), storeKind: "memory", memory: async () => store });
    const H = (p: string) => ({ "x-scout-project": p, "content-type": "application/json" });
    const said = await app.inject({ method: "POST", url: "/v1/memory/said", headers: H("ajanta"), payload: { text: "Kaju katli 900 rupaye kilo, aur Mangalvaar ko band" } });
    expect(said.json().added.map((f: { kind: string }) => f.kind).sort()).toEqual(["price", "timing"]);
    const mine = (await app.inject({ method: "GET", url: "/v1/memory", headers: H("ajanta") })).json();
    expect(mine.facts).toHaveLength(2);
    expect(mine.store).toBe("memory");
    expect((await app.inject({ method: "GET", url: "/v1/memory", headers: H("other-shop") })).json().facts).toEqual([]);
    expect((await app.inject({ method: "DELETE", url: "/v1/memory", headers: { "x-scout-project": "ajanta" } })).json().removed).toBe(2);
    await app.close();
  });
});

it("keeps multiple product-price-unit pairs and a closure from one utterance", () => {
  const facts = factsFromSaid("Kaju katli ₹1,200 per kilo aur लड्डू 400 रुपये किलो, Sunday ko band");
  expect(facts.map(f => f.text)).toEqual(["Kaju katli: ₹1200 per kilo", "लड्डू: ₹400 per किलो", "closed on Sunday"]);
});

it.each(["Bread 40 packets", "Bread 40 packet", "Bread ₹50 per packet?", "Bread ₹50 per packet nahi", "Bread ₹50 per packet, Bread ₹55 per packet"])("does not file an uncertain price from %s", said => {
  expect(factsFromSaid(said).filter(f => f.kind === "price")).toEqual([]);
});
