/** Deterministic checks over agnost-evals/claim-sourcing.jsonl: a factual claim survives only if it is backed by what it cites. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { verifyClaim } from "@scout/creative";

interface Row { id: string; why: string; claim: { text: string; source: string; evidenceId?: string; quote: string }; evidence: Record<string, { title: string; snippet: string }>; voice: string[]; expect: "keep" | "drop" }
const rows: Row[] = readFileSync(new URL("../../../agnost-evals/claim-sourcing.jsonl", import.meta.url), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("claim sourcing", () => {
  for (const r of rows)
    it(`${r.id}: ${r.why}`, () => {
      const profile = { customerVoice: [{ quotes: r.voice.map((text) => ({ text })) }] } as never;
      const out = verifyClaim(r.claim, new Map(Object.entries(r.evidence)), profile);
      expect(out ? "keep" : "drop").toBe(r.expect);
    });
});
