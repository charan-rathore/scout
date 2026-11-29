import { describe, expect, it } from "vitest";
import { pickVoiceIndex, spokenAck, spokenSummary, voiceErrorMessage, isVoiceLang } from "../src/lib/voice-text";

const ev = (taskKind: string, applicability = "active") => ({ taskKind, applicability }) as never;
const view = (over: Record<string, unknown> = {}) =>
  ({
    investigation: { id: "i", title: "t", activeRevision: 2 },
    revision: { number: 2, summary: [] },
    evidence: [ev("comparable_ads"), ev("comparable_ads"), ev("consumer_discussions"), ev("price_check", "excluded")],
    run: { revisionNumber: 2, status: "completed", stats: { externalCalls: 1, cacheHits: 0, reusedEvidence: 3 } },
    ...over,
  }) as never;

describe("voiceErrorMessage", () => {
  it("is silent when we stopped the mic ourselves", () => expect(voiceErrorMessage("aborted")).toBeNull());
  it("explains a blocked microphone and offers typing", () => {
    expect(voiceErrorMessage("not-allowed")).toMatch(/blocked.*type/i);
    expect(voiceErrorMessage("service-not-allowed")).toMatch(/blocked/i);
  });
  it("covers the other engine errors with a next step", () => {
    for (const c of ["no-speech", "audio-capture", "network", "language-not-supported", "weird"]) expect(voiceErrorMessage(c)).toBeTruthy();
  });
});

describe("pickVoiceIndex", () => {
  const voices = [
    { lang: "en-US", name: "Alex" },
    { lang: "hi-IN", name: "Lekha" },
    { lang: "hi-IN", name: "Google हिन्दी" },
    { lang: "en-IN", name: "Rishi" },
  ];
  it("prefers exact locale, then a quality voice", () => {
    expect(pickVoiceIndex(voices, "hi-IN")).toBe(2);
    expect(pickVoiceIndex(voices, "en-IN")).toBe(3);
  });
  it("falls back to the same language, and to none", () => {
    expect(pickVoiceIndex([{ lang: "en-GB", name: "Daniel" }], "en-IN")).toBe(0);
    expect(pickVoiceIndex([{ lang: "fr-FR", name: "Thomas" }], "hi-IN")).toBe(-1);
    expect(pickVoiceIndex([], "hi-IN")).toBe(-1);
  });
});

describe("spokenSummary", () => {
  it("counts only evidence that is in scope and labels replay data in English", () => {
    const s = spokenSummary(view(), "en-IN", { replay: true });
    expect(s).toContain("Revision 2 is ready");
    expect(s).toContain("2 comparable ads");
    expect(s).toContain("1 customer post");
    expect(s).not.toContain("price listing"); // excluded
    expect(s).toContain("1 new search");
    expect(s).toContain("recorded sample data");
  });
  it("says nothing about reuse on the first revision, and nothing about replay when live", () => {
    const s = spokenSummary(view({ revision: { number: 1, summary: [] } }), "en-IN", { replay: false });
    expect(s).not.toMatch(/search/);
    expect(s).not.toMatch(/recorded/);
  });
  it("reads a zero-search revision as reuse", () => {
    const s = spokenSummary(view({ run: { revisionNumber: 2, status: "completed", stats: { externalCalls: 0, cacheHits: 0, reusedEvidence: 4 } } }), "en-IN", { replay: false });
    expect(s).toContain("kept your earlier work");
  });
  it("a restore starts no run: it says no new searches were needed, even though the view carries the previous run", () => {
    const restored = view({ revision: { number: 3, summary: [] }, run: { revisionNumber: 2, status: "partial", stats: { externalCalls: 2, cacheHits: 0, reusedEvidence: 1 } } });
    const en = spokenSummary(restored, "en-IN", { replay: false });
    expect(en).toContain("No new searches needed");
    expect(en).not.toContain("could not finish");
    expect(spokenSummary(restored, "hi-IN", { replay: false })).toContain("कोई नई खोज नहीं");
  });
  it("is honest when part of the run failed", () => {
    expect(spokenSummary(view({ run: { revisionNumber: 2, status: "partial", stats: { externalCalls: 1, cacheHits: 0, reusedEvidence: 0 } } }), "en-IN", { replay: false })).toContain("could not finish");
  });
  it("speaks Hindi in Devanagari, including the replay label", () => {
    const s = spokenSummary(view(), "hi-IN", { replay: true });
    expect(s).toContain("संशोधन 2 तैयार");
    expect(s).toContain("2 मिलते-जुलते विज्ञापन");
    expect(s).toContain("रिकॉर्ड किया हुआ सैंपल डेटा");
  });
});

describe("misc", () => {
  it("acknowledges export and restore in both languages", () => {
    expect(spokenAck("export", "en-IN")).toMatch(/brief/i);
    expect(spokenAck("restore", "hi-IN")).toMatch(/संशोधन/);
  });
  it("validates stored language prefs", () => {
    expect(isVoiceLang("hi-IN")).toBe(true);
    expect(isVoiceLang("fr-FR")).toBe(false);
  });
});
