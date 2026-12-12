import { describe, expect, it } from "vitest";
import { createMemorySpendGuard } from "../src/live-guard.js";

describe("health can say what is left of today's live budget", () => {
  it("reports the cap and what a reservation leaves", async () => {
    const guard = createMemorySpendGuard(10_000);
    expect(await guard.remaining()).toBe(10_000);
    const ticket = await guard.reserve(3_000);
    expect(ticket).not.toBeNull();
    expect(await guard.remaining()).toBe(7_000);
    await ticket!.settle(1_100);
    expect(await guard.remaining()).toBe(8_900);
  });

  it("says unknown rather than comfortable when there is no cap", async () => {
    expect(await createMemorySpendGuard(0).remaining()).toBeNull();
  });

  it("never reports a negative balance", async () => {
    const guard = createMemorySpendGuard(1_000);
    const ticket = await guard.reserve(900);
    await ticket!.settle(5_000);
    expect(await guard.remaining()).toBe(0);
  });
});
