/** Deterministic checks over the starter datasets in /agnost-evals (grocery, sweet shop, bakery; Hinglish; no medical). */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { neutralityIssues } from "../src/review-ask.js";
import { peerBenchmark } from "../src/local-peers.js";

const rows = <T>(name: string): T[] =>
  readFileSync(new URL(`../../../agnost-evals/${name}.jsonl`, import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l) as T);

describe("review-ask wording is neutral", () => {
  for (const r of rows<{ id: string; input: string; expect: "ok" | "flag"; why: string }>("review-ask-wording"))
    it(`${r.id}: ${r.why}`, () => {
      const bare = r.input.replace(/^[^:]+: /, "").replace(/https?:\/\/\S+/g, "link");
      expect(neutralityIssues(bare).length > 0 ? "flag" : "ok").toBe(r.expect);
    });
});

describe("peer benchmark says no data instead of guessing", () => {
  for (const r of rows<{ id: string; peers: { value: number; count: number }[]; expect: { reviewMedian: number | null; ratingMedian: number | null }; why: string }>("peer-benchmark-honesty"))
    it(`${r.id}: ${r.why}`, () => {
      const b = peerBenchmark(r.peers.map((p) => ({ rating: p })));
      expect(b.reviewMedian ?? null).toBe(r.expect.reviewMedian);
      expect(b.ratingMedian ?? null).toBe(r.expect.ratingMedian);
    });
});
