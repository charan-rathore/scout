import { describe, expect, it, vi } from "vitest";
import { lookupRecovery, retryMoveWhenOnline, savedMoveFor } from "./weekly-move-recovery";

describe("offline weekly moves", () => {
  it("never shows another shop's saved answer", () => {
    const saved = { query: "Scout Bakehouse, Whitefield" };
    expect(savedMoveFor(saved, "Scout Bakehouse, Jayanagar")).toBeNull();
    expect(savedMoveFor(saved, " Scout BAKEHOUSE,  Whitefield ")).toBe(saved);
    expect(savedMoveFor(null, "Scout Bakehouse, Whitefield")).toBeNull();
  });

  it("does not fold a case-sensitive Maps link", () => {
    const saved = { query: "https://maps.app.goo.gl/Ab12" };
    expect(savedMoveFor(saved, "https://maps.app.goo.gl/ab12")).toBeNull();
    expect(savedMoveFor(saved, " https://maps.app.goo.gl/Ab12 ")).toBe(saved);
  });

  it("retries only the active lookup, once", () => {
    const target = new EventTarget();
    const old = new AbortController();
    const current = new AbortController();
    const staleRetry = vi.fn();
    const currentRetry = vi.fn();
    retryMoveWhenOnline(target, old.signal, staleRetry);
    old.abort();
    retryMoveWhenOnline(target, current.signal, currentRetry);
    target.dispatchEvent(new Event("online"));
    target.dispatchEvent(new Event("online"));
    expect(staleRetry).not.toHaveBeenCalled();
    expect(currentRetry).toHaveBeenCalledTimes(1);
  });
});

describe("lookup recovery", () => {
  it.each(["provider_unavailable", "budget_exceeded", undefined])("never blames the shop for %s", code => {
    expect(lookupRecovery(code, null, 1)).toEqual({ attempts: 0, speech: null });
    expect(lookupRecovery(code, "english", 1).speech).toContain("try again later");
    expect(lookupRecovery(code, "hindi", 0).speech).toContain("थोड़ी देर");
    expect(lookupRecovery(code, "hinglish", 0).speech).toContain("Thodi der");
  });
  it("offers Maps only after consecutive validation failures, silently for typing", () => {
    expect(lookupRecovery("validation_failed", null, 0)).toEqual({ attempts: 1, speech: null });
    expect(lookupRecovery("validation_failed", "english", 0).speech).toContain("area");
    expect(lookupRecovery("validation_failed", "english", 1).speech).toContain("Maps");
  });
});
