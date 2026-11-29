import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compile, compileRules, guardModelOp, normalizeSpeech, type IntentModel } from "@scout/compiler";
import { Scope, type ResearchOp } from "@scout/contracts";

const suite = JSON.parse(readFileSync(new URL("../../../evals/intent/cases.json", import.meta.url), "utf8"));
const current = { ...suite.current, scope: Scope.parse(suite.current.scope) };

function check(op: ResearchOp, exp: Record<string, unknown>) {
  expect(op.operation).toBe(exp.operation);
  if (op.operation === "create_investigation") {
    if (exp.category) expect(op.scope.category).toBe(exp.category);
    if (exp.topics) expect(op.scope.topics).toEqual(exp.topics);
    if (exp.tasks) expect([...op.requestedTasks].sort()).toEqual([...(exp.tasks as string[])].sort());
    if (exp.exclude) expect(op.scope.exclude).toEqual(exp.exclude);
  }
  if (op.operation === "revise_investigation") {
    if ("priceMax" in exp) expect(op.scopePatch.priceMax).toBe(exp.priceMax);
    if (exp.brandOrigin) expect(op.scopePatch.brandOrigin).toBe(exp.brandOrigin);
    if (exp.preserve) expect(op.preserve).toEqual(exp.preserve);
  }
  if (op.operation === "restore_revision") expect(op.targetRevision).toBe(exp.targetRevision);
  if (op.operation === "clarify") expect(op.reason).toBe(exp.reason);
  if (op.operation === "export_investigation") expect(op.format).toBe(exp.format);
}

describe("Benchmark A: intent fidelity (rules)", () => {
  for (const c of suite.cases) {
    it(c.id, () => {
      const ctx = c.withCurrent ? { current: { ...current, revision: c.currentRevision ?? 1, parentRevision: c.currentRevision ? c.currentRevision - 1 : null } } : {};
      check(compileRules(c.text, ctx), c.expect);
    });
  }
});

describe("model guard", () => {
  it("puts back a constraint the model dropped", async () => {
    const lazy: IntentModel = {
      name: "lazy",
      propose: async () => ({
        operation: "create_investigation",
        scope: { objective: "x", category: "sunscreen", topics: [], brandOrigin: "any", currency: "INR", exclude: [], market: "IN" },
        requestedTasks: ["comparable_ads"],
      }),
    };
    // a phrasing the rules can't place a category for, so the model is consulted
    const r = await compile("ads for SPF-ish stuff under ₹500 from Indian brands, not Lakmé, for the gel thing", {}, lazy);
    const g = guardModelOp("under ₹500 Indian brands not Lakmé", r.op);
    expect(g.op.operation).toBe("create_investigation");
    if (g.op.operation === "create_investigation") {
      expect(g.op.scope.priceMax).toBe(500);
      expect(g.op.scope.brandOrigin).toBe("indian");
      expect(g.op.scope.exclude).toContain("Lakmé");
    }
  });

  it("falls back to rules when the model returns junk", async () => {
    const junk: IntentModel = { name: "junk", propose: async () => ({ hello: "world" }) };
    const r = await compile("find more like this", {}, junk);
    expect(r.source).toBe("rules");
    expect(r.op.operation).toBe("clarify");
  });
});

describe("speech normalisation (Hindi / Devanagari)", () => {
  it("leaves English and Roman Hinglish untouched", () => {
    for (const s of ["only show things under 1.5k", "500 rupees se kam wale products dikhao", ""]) expect(normalizeSpeech(s)).toBe(s);
  });
  it("converts Devanagari digits and Hindi number words", () => {
    expect(normalizeSpeech("₹५०० से कम")).toContain("500");
    expect(normalizeSpeech("पाँच सौ रुपये")).toContain("500 rupees");
    expect(normalizeSpeech("डेढ़ हज़ार रुपये")).toContain("1500 rupees");
    expect(normalizeSpeech("ढाई सौ रुपये")).toContain("250 rupees");
    expect(normalizeSpeech("एक हज़ार पाँच सौ रुपये")).toContain("1500 rupees");
    expect(normalizeSpeech("सौ रुपये")).toContain("100 rupees");
  });
  it("does not read the verb 'दो' (give) as the number two", () => {
    expect(normalizeSpeech("कस्टमर रिसर्च रहने दो")).not.toMatch(/\b2\b/);
    expect(normalizeSpeech("कीमत की सीमा हटा दो")).not.toMatch(/\b2\b/);
  });
  it("tells 'से कम' (under) from 'कम से कम' (at least)", () => {
    expect(normalizeSpeech("कम से कम ५०० रुपये")).toContain("at least");
    expect(normalizeSpeech("५०० रुपये से कम")).toContain("se kam");
  });
  it("does not trust inherited object keys as number words", () => {
    expect(normalizeSpeech("constructor toString सौ")).toContain("100");
  });
});
