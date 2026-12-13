import { describe, expect, it } from "vitest";
import type { InvestigationView } from "@scout/contracts";
import { ownerLanguage, requestLanguage } from "../src/language.js";

describe("ownerLanguage: the language the owner asked in", () => {
  it("is Hindi for Devanagari, with or without English words in it", () => {
    expect(ownerLanguage("दिवाली के लिए reel बनाओ")).toBe("hi-IN");
    expect(ownerLanguage("Cadbury जैसा ad चाहिए")).toBe("hi-IN");
  });
  it("is Hindi for Hinglish typed in English letters", () => {
    expect(ownerLanguage("Diwali ke liye ek reel banao")).toBe("hi-IN");
    expect(ownerLanguage("Kesar kaju katli ke ads")).toBe("hi-IN");
    expect(ownerLanguage("mujhe sweets ka ad chahiye")).toBe("hi-IN");
  });
  it("is English for English, including English words that look Hindi-ish", () => {
    expect(ownerLanguage("Make a Diwali reel for my sweet shop like Cadbury's")).toBe("en-IN");
    expect(ownerLanguage("Block-print kurtas under ₹1,500")).toBe("en-IN");
    expect(ownerLanguage("A mere banana milkshake, ho ho")).toBe("en-IN");
  });
});

type Row = { number: number; parentNumber: number | null; restoredFrom?: number; said?: { text: string; lang?: string; channel?: string } };
const rev = (number: number, parentNumber: number | null, said?: { text: string; lang?: string }, restoredFrom?: number): Row =>
  ({ number, parentNumber, ...(restoredFrom ? { restoredFrom } : {}), ...(said ? { said: { channel: "unknown", ...said } } : {}) });
/** The view as the API sends it: the current revision in full (with its operation), the history as rows. */
const viewAt = (current: Row, all: Row[]) => {
  const operation = current.restoredFrom
    ? { operation: "restore_revision", baseRevision: current.parentNumber, targetRevision: current.restoredFrom }
    : { operation: "revise_investigation" };
  const { restoredFrom: _, ...full } = current;
  return { revision: { ...full, operation, summary: [], createdAt: "" }, revisions: all.map((r) => ({ ...r, summary: [], createdAt: "" })) } as unknown as InvestigationView;
};

describe("requestLanguage: the language of the words behind a research", () => {
  it("uses the language the client heard, even when the words are English (a live call's request)", () => {
    const r1 = rev(1, null, { text: "Diwali gift hamper reel for a sweet shop", lang: "hi-IN" });
    expect(requestLanguage(viewAt(r1, [r1]))).toBe("hi-IN");
  });
  it("reads the words when no language was kept (revisions from before 0.26.0)", () => {
    const hi = rev(1, null, { text: "मिठाई के ads" });
    const en = rev(1, null, { text: "sweet shop ads" });
    expect(requestLanguage(viewAt(hi, [hi]))).toBe("hi-IN");
    expect(requestLanguage(viewAt(en, [en]))).toBe("en-IN");
  });
  it("a button restore takes the language of the revision it brought back, not of the one it was restored from", () => {
    // Rewind's real shape: restoring 1 while on 2 makes revision 3 with parent 2 and target 1
    const r1 = rev(1, null, { text: "मिठाई के ads", lang: "hi-IN" });
    const r2 = rev(2, 1, { text: "only under ₹500", lang: "en-IN" });
    const r3 = rev(3, 2, undefined, 1);
    expect(requestLanguage(viewAt(r3, [r1, r2, r3]))).toBe("hi-IN");
    expect(requestLanguage(viewAt(r2, [r1, r2, r3]))).toBe("en-IN");
    // a wordless change made on top of the restore keeps going back through it to revision 1
    const r4 = rev(4, 3);
    expect(requestLanguage(viewAt(r4, [r1, r2, r3, r4]))).toBe("hi-IN");
    // a restore said out loud uses the words it was said in
    const r5 = rev(5, 4, { text: "go back to the second one", lang: "en-IN" }, 2);
    expect(requestLanguage(viewAt(r5, [r1, r2, r3, r4, r5]))).toBe("en-IN");
  });
  it("is undefined when nothing said was kept, and survives a broken parent chain", () => {
    const r1 = rev(1, null);
    expect(requestLanguage(viewAt(r1, [r1]))).toBeUndefined();
    const loop = rev(2, 2);
    expect(requestLanguage(viewAt(loop, [loop]))).toBeUndefined();
    const a = rev(3, 4, undefined, 4), b = rev(4, 3, undefined, 3);
    expect(requestLanguage(viewAt(a, [a, b]))).toBeUndefined();
  });
});
