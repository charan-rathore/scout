import { describe, expect, it } from "vitest";
import { createDoubleSpaceShortcut } from "../src/lib/double-space";

const key = (options: Partial<KeyboardEvent> = {}) =>
  ({ key: " ", repeat: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null, ...options }) as KeyboardEvent;

describe("workspace double Space", () => {
  it("activates once for two distinct presses within the interval", () => {
    const press = createDoubleSpaceShortcut();
    expect(press(key(), 100, false)).toBe(false);
    expect(press(key(), 400, false)).toBe(true);
    expect(press(key(), 450, false)).toBe(false);
  });

  it("ignores slow, repeated, composed and blocked events", () => {
    const press = createDoubleSpaceShortcut();
    expect(press(key(), 100, false)).toBe(false);
    expect(press(key(), 500, false)).toBe(false);
    expect(press(key({ repeat: true }), 510, false)).toBe(false);
    expect(press(key({ isComposing: true }), 520, false)).toBe(false);
    expect(press(key(), 530, true)).toBe(false);
    expect(press(key(), 540, false)).toBe(false);
  });
});
