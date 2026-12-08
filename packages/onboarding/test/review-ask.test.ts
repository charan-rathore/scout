import { describe, expect, it } from "vitest";
import { ASK_AFTER_MS, captureWords, confirmWords, eligibleForAsk, invitationText, neutralityIssues, pasteText, reviewLinkFor, type OrderForAsk } from "../src/review-ask.js";

const PID = "ChIJN1t_tDeuEmsRUsoyG83frY4";
const H = 3600_000;
const now = 1_800_000_000_000;
const ord = (ref: string, p: Partial<OrderForAsk> = {}): OrderForAsk => ({ ref, fulfilledAt: now - 5 * H, optedInAt: now - 20 * H, ...p });

describe("review link", () => {
  it("builds from an ID-verified place only", () => {
    expect(reviewLinkFor({ placeId: PID, idVerified: true })).toEqual({ ok: true, url: `https://search.google.com/local/writereview?placeid=${PID}`, source: "place-id" });
    expect(reviewLinkFor({ placeId: PID, idVerified: false }).ok).toBe(false);
    expect(reviewLinkFor({ idVerified: true }).ok).toBe(false);
    expect(reviewLinkFor({ placeId: "short", idVerified: true }).ok).toBe(false);
  });
  it("accepts the owner's own link, rejects another shop's or a lookalike host", () => {
    const own = `https://search.google.com/local/writereview?placeid=${PID}`;
    expect(reviewLinkFor({ placeId: PID, idVerified: false }, own)).toMatchObject({ ok: true, source: "owner-link" });
    expect(reviewLinkFor({ placeId: "ChIJother_other_other_other", idVerified: true }, own).ok).toBe(false);
    expect(reviewLinkFor({ placeId: PID, idVerified: true }, "https://search.google.com.evil.example/local/writereview?placeid=" + PID).ok).toBe(false);
    expect(reviewLinkFor({ placeId: PID, idVerified: true }, "http://search.google.com/local/writereview?placeid=" + PID).ok).toBe(false);
    expect(reviewLinkFor({ idVerified: false }, "https://g.page/r/CabcDEF123/review")).toMatchObject({ ok: true });
    expect(reviewLinkFor({ idVerified: false }, "https://g.page/r/CabcDEF123/")).toMatchObject({ ok: false });
  });
});

describe("neutral invitation", () => {
  const url = reviewLinkFor({ placeId: PID, idVerified: true });
  if (!url.ok) throw new Error("setup");
  for (const shop of ["Sharma Sweets", "Annapurna Bakery", "Gupta General Store", "Raju Kirana"])
    for (const lang of ["en", "hi-Latn", "hi"] as const)
      it(`${shop} / ${lang}: contains the link and nothing that steers`, () => {
        const t = invitationText(shop, url.url, lang);
        expect(t).toContain(url.url);
        expect(t).toContain(shop);
        expect(neutralityIssues(t.replace(shop, "Shop").replace(url.url, "link"))).toEqual([]);
      });
  it("is identical in shape for everyone (no per-customer input)", () => {
    expect(invitationText("Sharma Sweets", url.url, "en")).toBe(invitationText("Sharma Sweets", url.url, "en"));
  });
  it("flags stars, praise, rewards and pressure, in English and Hindi", () => {
    for (const bad of ["Please give us 5 stars", "Leave a good review", "Write a great review!", "Get 10% off for a review", "free laddu if you review", "review zaroor karein", "५ स्टार दीजिए", "रिव्यू लिखिए और छूट पाइए", "Rate us ⭐"])
      expect(neutralityIssues(bad).length, bad).toBeGreaterThan(0);
    expect(neutralityIssues("Share how it went, the good and the bad, in your own words")).toEqual([]);
  });
  it("needs a shop name", () => { expect(() => invitationText("  ", "https://x.example", "en")).toThrow(); });
});

describe("who may be asked", () => {
  it("asks every consenting, fulfilled, recent order, with no rating or mood input", () => {
    const r = eligibleForAsk([ord("a"), ord("b"), ord("c")], now);
    expect(r.eligible.map(o => o.ref)).toEqual(["a", "b", "c"]);
    expect(r.needsOwnerApproval).toBe(true);
  });
  it("never asks without consent, after opt-out, twice, too soon, too late or on duplicates", () => {
    const r = eligibleForAsk([
      ord("nc", { optedInAt: undefined }), ord("late-consent", { optedInAt: now }), ord("out", { optedOut: true }), ord("again", { askedAt: now - H }),
      ord("soon", { fulfilledAt: now - ASK_AFTER_MS + 1000 }), ord("old", { fulfilledAt: now - 15 * 24 * H, optedInAt: now - 16 * 24 * H }), ord("ok"), ord("ok"), ord(""),
    ], now);
    expect(r.eligible.map(o => o.ref)).toEqual(["ok"]);
    expect(Object.fromEntries(r.skipped.map(s => [s.ref || "empty", s.reason]))).toEqual({ nc: "no-consent", "late-consent": "no-consent", out: "opted-out", again: "already-asked", soon: "too-soon", old: "too-old", ok: "invalid", empty: "invalid" });
  });
  it("opted-out beats opted-in", () => { expect(eligibleForAsk([ord("x", { optedOut: true })], now).eligible).toEqual([]); });
  it("nothing eligible means nothing to approve", () => { expect(eligibleForAsk([], now).needsOwnerApproval).toBe(false); });
});

describe("the customer's own words", () => {
  it("keeps their words and posts nothing until they confirm", () => {
    const w = captureWords("  Mithai taaza thi,   dukaan   saaf.  ");
    expect(w.original).toBe("Mithai taaza thi, dukaan saaf.");
    expect(pasteText(w)).toBeUndefined();
    expect(pasteText(confirmWords(w, "original"))).toBe(w.original);
  });
  it("a faithful translation can be confirmed; a complaint stays a complaint", () => {
    const w = captureWords("Bread thoda baasi tha, 2 din purana laga", "The bread felt a bit stale, it seemed 2 days old");
    expect(w.translationIssues).toEqual([]);
    expect(pasteText(confirmWords(w, "translation"))).toBe("The bread felt a bit stale, it seemed 2 days old");
  });
  it("blocks a translation that adds praise, rewards or numbers", () => {
    const o = "Dukaan theek thi, saaman mil gaya";
    for (const t of ["The shop was excellent, five stars!", "Shop was fine, got a discount on my goods", "Shop was fine, saved 40 rupees", "ok"]) {
      const w = captureWords(o, t);
      expect(w.translationIssues.length, t).toBeGreaterThan(0);
      expect(() => confirmWords(w, "translation")).toThrow();
    }
  });
  it("allows the customer to edit, and refuses empty or oversize text", () => {
    const w = captureWords("achha laga", "I liked it");
    expect(pasteText(confirmWords(w, { edited: "  I liked it a lot  " }))).toBe("I liked it a lot");
    expect(() => confirmWords(w, { edited: "  " })).toThrow();
    expect(() => captureWords("   ")).toThrow();
    expect(() => captureWords("x".repeat(4001))).toThrow();
    expect(() => confirmWords(captureWords("hi"), "translation")).toThrow();
  });
});
