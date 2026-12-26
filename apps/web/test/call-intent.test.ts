import { beforeEach, describe, expect, it, vi } from "vitest";
import { askForCall, takeCallIntent } from "../src/lib/call-intent";

const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

describe("asking for a call from another page", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
  });

  it("is taken once", () => {
    askForCall(click);
    expect(takeCallIntent()).toBe(true);
    expect(takeCallIntent()).toBe(false);
  });
  it("goes stale when the talk screen never opened", () => {
    askForCall(click);
    expect(takeCallIntent(Date.now() + 60_000)).toBe(false);
  });
  it("is not made by opening Scout in a new tab or window", () => {
    for (const other of [{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }]) askForCall({ ...click, ...other });
    expect(takeCallIntent()).toBe(false);
  });
});
