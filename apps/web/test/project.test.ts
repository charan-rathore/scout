import { afterEach, describe, expect, it, vi } from "vitest";

// api.ts reads import.meta.env at import time; a tiny localStorage stand-in is enough for these tests.
function fakeStorage(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("per-browser project id", () => {
  it("creates a private random id on first use and keeps it", async () => {
    const store = fakeStorage();
    vi.stubGlobal("localStorage", store);
    const { project } = await import("../src/lib/api");
    const a = project();
    expect(a).toMatch(/^u-[a-f0-9]{20}$/);
    expect(project()).toBe(a);
    expect(store.m.get("scout.project")).toBe(a);
  });

  it("two browsers never share an id (so one visitor cannot see another's investigations)", async () => {
    vi.stubGlobal("localStorage", fakeStorage());
    const { project: p1 } = await import("../src/lib/api");
    const first = p1();
    vi.resetModules();
    vi.stubGlobal("localStorage", fakeStorage());
    const { project: p2 } = await import("../src/lib/api");
    expect(p2()).not.toBe(first);
  });

  it("respects an id that is already stored, and satisfies the API's header rule", async () => {
    vi.stubGlobal("localStorage", fakeStorage({ "scout.project": "my-project" }));
    const { project } = await import("../src/lib/api");
    expect(project()).toBe("my-project");
    vi.resetModules();
    vi.stubGlobal("localStorage", fakeStorage());
    const { project: fresh } = await import("../src/lib/api");
    expect(fresh()).toMatch(/^[a-z0-9_-]{2,60}$/i);
  });

  it("falls back to an in-page id (not a shared one) when storage is blocked", async () => {
    vi.stubGlobal("localStorage", { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } });
    const { project } = await import("../src/lib/api");
    const a = project();
    expect(a).toMatch(/^u-/);
    expect(project()).toBe(a);
  });
});
