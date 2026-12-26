import { describe, expect, it } from "vitest";
import { spring, springEasing } from "./motion";

describe("motion math", () => {
  it("the spring settles at 1 and the CSS easing ends exactly there", () => {
    expect(spring(3, 13, 0.62)).toBeCloseTo(1, 3);
    expect(springEasing().endsWith(", 1)")).toBe(true);
  });
});
