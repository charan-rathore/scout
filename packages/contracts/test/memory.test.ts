import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, MemoryBook, MemoryDidInput, MemoryEvent, MemoryEventInput } from "../src/index.js";

describe("the user memory contracts (MEM-01)", () => {
  it("is at least the version that added them", () => {
    const [major, minor] = CONTRACTS_VERSION.split(".").map(Number);
    expect(major! > 0 || minor! >= 22).toBe(true);
  });

  it("keeps the owner's words apart from what Scout made", () => {
    const e = MemoryEvent.parse({ id: "m1", at: "2026-12-12T10:00:00.000Z", kind: "made", title: "Wrote an ad script", words: "Diwali gift box", detail: ["hook: Ghar jaisa swaad"], thread: { type: "ad", id: "sb_1", from: "inv_1" } });
    expect(e.words).toBe("Diwali gift box");
    expect(MemoryEventInput.parse(e)).not.toHaveProperty("id");
  });

  it("accepts only the browser actions the server cannot see", () => {
    expect(MemoryDidInput.safeParse({ action: "shared", what: "Diwali reel on WhatsApp" }).success).toBe(true);
    expect(MemoryDidInput.safeParse({ action: "posted", what: "x" }).success).toBe(false);
  });

  it("names pages so they can link to each other", () => {
    expect(MemoryBook.safeParse({ pages: [{ slug: "index", title: "Shop memory", markdown: "[[shop|About]]" }], events: 0 }).success).toBe(true);
    expect(MemoryBook.safeParse({ pages: [{ slug: "../x", title: "t", markdown: "" }], events: 0 }).success).toBe(false);
  });
});
