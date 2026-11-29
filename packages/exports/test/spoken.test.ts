import { describe, expect, it } from "vitest";
import { phoneReply, spokenInsight } from "../src/spoken.js";

describe("spokenInsight", () => {
  it("speaks the known patterns in Hindi", () => {
    expect(spokenInsight('4 of 6 customer posts mention "white cast".', "hi-IN")).toBe('6 ग्राहक पोस्ट में से 4 में "white cast" का ज़िक्र है।');
    expect(spokenInsight('9 of 9 comparable ads address "white cast" in their copy.', "hi-IN")).toContain("9 विज्ञापनों में से 9");
    expect(spokenInsight("1 comparable ad has a verified price at or below ₹500.", "hi-IN")).toBe("1 विज्ञापनों की जुड़ी लिस्टिंग की कीमत ₹500 या उससे कम है।");
    expect(spokenInsight("3 comparable ads have a verified price under ₹500.", "hi-IN")).toBe("3 विज्ञापनों की जुड़ी लिस्टिंग की कीमत ₹500 से कम है।");
  });
  it("leaves English and unknown wording untouched", () => {
    const en = '4 of 6 customer posts mention "white cast".';
    expect(spokenInsight(en, "en-IN")).toBe(en);
    expect(spokenInsight("Customers raise it more often than ads answer it.", "hi-IN")).toBe("Customers raise it more often than ads answer it.");
  });
});

describe("phoneReply", () => {
  const view = (insights: Array<{ text: string }>) =>
    ({
      investigation: { id: "i", title: "t", activeRevision: 1 },
      revision: { number: 1, summary: [] },
      evidence: [{ taskKind: "comparable_ads", applicability: "active" }],
      run: { revisionNumber: 1, status: "completed", stats: { externalCalls: 2, cacheHits: 0, reusedEvidence: 0 } },
      insights,
    }) as never;
  it("adds the strongest pattern after the summary, in the caller's language", () => {
    expect(phoneReply(view([{ text: '4 of 6 customer posts mention "white cast".' }]), "hi-IN", { replay: false })).toMatch(/सबसे अहम बात: 6 ग्राहक पोस्ट में से 4/);
    expect(phoneReply(view([{ text: "x" }]), "en-IN", { replay: false })).toMatch(/The main thing: x$/);
  });
  it("is just the summary when there are no insights", () => {
    expect(phoneReply(view([]), "en-IN", { replay: false })).not.toMatch(/main thing/);
  });
});
