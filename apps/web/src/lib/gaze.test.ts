import { describe, expect, it } from "vitest";
import { gazeToward, stepGaze } from "./gaze";

const box = { left: 100, top: 100, width: 100, height: 100 };

describe("bird gaze", () => {
  it("looks straight ahead at its own centre and turns towards the pointer", () => {
    expect(gazeToward(150, 150, box)).toEqual({ x: 0, y: 0 });
    expect(gazeToward(150 + 160, 150, box).x).toBeCloseTo(0.5);
    expect(gazeToward(150 - 160, 150, box).x).toBeCloseTo(-0.5);
  });
  it("never turns past its limit, however far the pointer goes", () => {
    const far = gazeToward(5000, -5000, box);
    expect(far.x).toBe(1);
    expect(far.y).toBe(-1);
  });
  it("eases towards the target at the same speed on any frame rate", () => {
    const at60 = Array.from({ length: 6 }).reduce<{ x: number; y: number }>((g) => stepGaze(g, { x: 1, y: 0 }, 1000 / 60), { x: 0, y: 0 });
    const at30 = Array.from({ length: 3 }).reduce<{ x: number; y: number }>((g) => stepGaze(g, { x: 1, y: 0 }, 1000 / 30), { x: 0, y: 0 });
    expect(at60.x).toBeCloseTo(at30.x, 5);
    expect(stepGaze({ x: 0, y: 0 }, { x: 1, y: 1 }, 2000).x).toBeCloseTo(1, 5);
  });
});
