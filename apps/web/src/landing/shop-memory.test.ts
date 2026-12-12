import { describe, expect, it } from "vitest";
import { DAY_MS, ageOf, recall, remember } from "./shop-memory";

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }; };

describe("shop memory", () => {
  it("answers the same shop again, whatever the case and spacing", () => {
    const s = mem();
    remember({ query: "Ajanta Sweets, Bareilly", at: 1000, report: { r: 1 }, move: { m: 1 } }, s, 1000);
    expect(recall("  ajanta   sweets, BAREILLY ", s, 2000)?.report).toEqual({ r: 1 });
    expect(recall("Karachi Bakery", s, 2000)).toBeNull();
  });

  it("forgets after a day, and drops the stale entry", () => {
    const s = mem();
    remember({ query: "Ajanta Sweets", at: 0, report: 1, move: 1 }, s, 0);
    expect(recall("Ajanta Sweets", s, DAY_MS - 1)).not.toBeNull();
    expect(recall("Ajanta Sweets", s, DAY_MS + 1)).toBeNull();
    expect(JSON.parse(s.m.get("scout.shopMemory.v1")!)).toEqual([]);
  });

  it("keeps Maps links exact and holds at most a dozen shops, newest first", () => {
    const s = mem();
    for (let i = 0; i < 15; i++) remember({ query: `Shop ${i}`, at: i, report: i, move: i }, s, i);
    expect(recall("Shop 0", s, 20)).toBeNull();
    expect(recall("Shop 14", s, 20)?.report).toBe(14);
    remember({ query: "https://maps.app.goo.gl/AbC", at: 30, report: "a", move: "a" }, s, 30);
    expect(recall("https://maps.app.goo.gl/abc", s, 31)).toBeNull();
  });

  it("says how old the answer is", () => {
    expect(ageOf(0, 60_000).en).toBe("just now");
    expect(ageOf(0, 3 * 3_600_000).en).toBe("3 hours ago");
  });
});
