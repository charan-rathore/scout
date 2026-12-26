import { describe, expect, it } from "vitest";
import { BEAT_AT, HOLD, demoFrame } from "./demo-beats";

describe("hero demo beats", () => {
  it("runs the six beats in order at the designed times", () => {
    expect([...BEAT_AT]).toEqual([0, 1600, 3800, 5800, 8000, 10500]);
    BEAT_AT.forEach((at, beat) => {
      expect(demoFrame(at, 100).beat).toBe(beat);
      if (beat) expect(demoFrame(at - 1, 100).beat).toBe(beat - 1);
    });
  });
  it("holds on the last beat, however long the page stays open", () => {
    for (const elapsed of [10_500, 60_000, Number.POSITIVE_INFINITY]) expect(demoFrame(elapsed, 100)).toEqual({ beat: HOLD, typed: 100 });
  });
  it("types her sentence during the first beat and keeps it whole after", () => {
    expect(demoFrame(0, 100).typed).toBe(0);
    expect(demoFrame(725, 100).typed).toBe(50);
    expect(demoFrame(1500, 100).typed).toBe(100);
    expect(demoFrame(1600, 100).typed).toBe(100);
  });
});
