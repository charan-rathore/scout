import { describe, expect, it } from "vitest";
import { channelCode, fulfill, makeCampaign, recordInquiry, restoreCampaign, serializeCampaign, summarize, taggedMessage, keepAfterExpiry } from "../src/lib/campaign-outcomes";
const c = makeCampaign({ message: "Paneer ₹190", price: 19001, contribution: 1501, stock: 3, expires: 1000, shareUntil: 900 }, "ABCDEF123456");
describe("manual campaign attribution", () => {
  it("does not count a code or inquiry as an order; preserves unknown source", () => {
    const rows = recordInquiry(c, [], "R1", "", undefined, 100);
    expect(summarize(c, rows, "last")).toMatchObject({ inquiries: 1, orders: 0, revenue: 0 });
    expect(summarize(c, fulfill(c, rows, "R1", 1, 200), "last").credit.unknown).toBe(19001);
  });
  it("allocates one actual sale across recorded touches without double counting or rounding loss", () => {
    const rows = fulfill(c, recordInquiry(c, [], "R1", channelCode(c, "whatsapp"), "reel", 100), "R1", 1, 200);
    expect(summarize(c, rows, "first").credit.reel).toBe(19001);
    expect(summarize(c, rows, "last").credit.whatsapp).toBe(19001);
    const m = summarize(c, rows, "linear");
    expect(m.credit.reel).toBe(9500); expect(m.credit.whatsapp).toBe(9501);
    expect(Object.values(m.credit).reduce((a,b) => a+b,0)).toBe(m.revenue);
    expect(m).toMatchObject({ orders: 1, revenue: 19001, contribution: 1501 });
  });
  it("rejects duplicate references, unrelated codes, expired offers and invalid fulfillment", () => {
    const rows = recordInquiry(c, [], "r1", channelCode(c, "status"), undefined, 100);
    expect(() => recordInquiry(c, rows, "R1", "", undefined, 200)).toThrow();
    expect(() => recordInquiry(c, rows, "R2", "WRONG", undefined, 200)).toThrow();
    expect(() => recordInquiry(c, rows, "R2", "", undefined, 1000)).toThrow();
    expect(() => fulfill(c, rows, "R1", 4, 200)).toThrow();
    expect(() => fulfill(c, rows, "R1", 1.5, 200)).toThrow();
    const sold = fulfill(c, rows, "R1", 3, 200);
    expect(() => fulfill(c, sold, "R1", 1, 300)).toThrow();
    expect(() => fulfill(c, recordInquiry(c, sold, "R2", "", undefined, 300), "R2", 1, 400)).toThrow();
  });
  it("keeps unique channel codes and does not count a repeated source twice", () => {
    expect(taggedMessage(c, "reel")).toContain("ABCDEF123456-IG");
    const rows = recordInquiry(c, [], "R1", channelCode(c, "reel"), "reel", 100);
    expect(rows[0]?.earlier).toBeUndefined();
  });
  it("accepts a code retyped on a phone: lowercase, spaces, missing hyphen or an en dash", () => {
    for (const typed of [" abcdef123456-ig ", "ABCDEF123456 IG", "abcdef123456ig", "ABCDEF123456\u2013IG", "ABCDEF123456\u2014IG"]) {
      expect(recordInquiry(c, [], "R1", typed, undefined, 100)[0]?.codeSource).toBe("reel");
    }
    expect(() => recordInquiry(c, [], "R1", "ABCDEF123456-XX", undefined, 100)).toThrow();
    expect(() => recordInquiry(c, [], "R1", "ABCDEF12345-IG", undefined, 100)).toThrow();
  });
  it("fulfils a reference typed in lowercase, as recordInquiry stores it", () => {
    const rows = recordInquiry(c, [], " ab1 ", "", undefined, 100);
    expect(fulfill(c, rows, "ab1", 1, 200)[0]).toMatchObject({ ref: "AB1", fulfilledUnits: 1 });
  });
  it("shows the funnel per quoted channel and flags mostly unattributed revenue", () => {
    let rows = recordInquiry(c, [], "A", channelCode(c, "whatsapp"), undefined, 100);
    rows = recordInquiry(c, rows, "B", channelCode(c, "whatsapp"), undefined, 101);
    rows = recordInquiry(c, rows, "C", "", undefined, 102);
    rows = fulfill(c, rows, "A", 1, 200);
    const s = summarize(c, rows, "last");
    expect(s.funnel.whatsapp).toEqual({ inquiries: 2, orders: 1 });
    expect(s.funnel.unknown).toEqual({ inquiries: 1, orders: 0 });
    expect(s.mostlyUnattributed).toBe(false);
    const u = summarize(c, fulfill(c, rows, "C", 2, 300), "last");
    expect(u.mostlyUnattributed).toBe(true);
    expect(summarize(c, [], "last").mostlyUnattributed).toBe(false);
  });
});

describe("week-long persistence", () => {
  const rows = fulfill(c, recordInquiry(c, [], "R1", channelCode(c, "reel"), "status", 100), "R1", 2, 200);
  it("round-trips a campaign and its records exactly", () => {
    expect(restoreCampaign(serializeCampaign(c, rows), 500)).toEqual({ campaign: c, rows });
  });
  it("keeps records for a week after the offer ends, then drops them", () => {
    expect(restoreCampaign(serializeCampaign(c, rows), c.expires + keepAfterExpiry)).toBeDefined();
    expect(restoreCampaign(serializeCampaign(c, rows), c.expires + keepAfterExpiry + 1)).toBeUndefined();
  });
  it("rejects corrupt or tampered storage instead of inventing revenue", () => {
    expect(restoreCampaign(null, 500)).toBeUndefined();
    expect(restoreCampaign("{nope", 500)).toBeUndefined();
    const bad = (f: (d: any) => void) => { const d = JSON.parse(serializeCampaign(c, rows)); f(d); return restoreCampaign(JSON.stringify(d), 500); };
    expect(bad(d => { d.rows[0].fulfilledUnits = 99; })).toBeUndefined();
    expect(bad(d => { d.rows[0].codeSource = "tv"; })).toBeUndefined();
    expect(bad(d => { d.rows.push(d.rows[0]); })).toBeUndefined();
    expect(bad(d => { d.campaign.code = "zz"; })).toBeUndefined();
  });
});
