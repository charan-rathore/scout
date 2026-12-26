import { describe, expect, it } from "vitest";
import { Damped, catmullChain, spring, springEasing } from "./motion";

describe("motion math", () => {
  it("the camera rail passes through every keyframe", () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 40 }, { x: 130, y: 300 }, { x: 600, y: 310 }];
    pts.forEach((p, i) => {
      const q = catmullChain(pts, i);
      expect(q.x).toBeCloseTo(p.x, 6);
      expect(q.y).toBeCloseTo(p.y, 6);
    });
  });
  it("the damped follow converges without overshoot at any frame rate", () => {
    for (const fps of [30, 60, 144]) {
      const d = new Damped([0]);
      let max = 0;
      for (let i = 0; i < fps * 3; i++) max = Math.max(max, d.step([100], 0.3, 1 / fps)[0]!);
      expect(max).toBeLessThanOrEqual(100.0001);
      expect(d.x[0]).toBeGreaterThan(99.5);
    }
  });
  it("the spring settles at 1 and the CSS easing ends exactly there", () => {
    expect(spring(3, 13, 0.62)).toBeCloseTo(1, 3);
    expect(springEasing().endsWith(", 1)")).toBe(true);
  });
});
