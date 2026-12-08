import { describe, expect, it } from "vitest";
import { createSpaceShortcut } from "../src/lib/space-shortcut";

const key = (options: Partial<KeyboardEvent> = {}) =>
  ({ key: " ", repeat: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null, ...options }) as KeyboardEvent;
const field = (selector: string) => {
  const target = { closest: (s: string) => (s.includes(selector) ? {} : null) };
  const E = (globalThis as { Element?: unknown }).Element;
  return { target, E };
};

describe("workspace single Space", () => {
  it("fires on one clean press", () => {
    const press = createSpaceShortcut(() => "single");
    expect(press(key(), 100, false)).toBe(true);
    expect(press(key(), 5000, false)).toBe(true);
  });

  it("ignores repeat, IME, modifiers, other keys and blocked pages", () => {
    const press = createSpaceShortcut(() => "single");
    expect(press(key({ repeat: true }), 1, false)).toBe(false);
    expect(press(key({ isComposing: true }), 2, false)).toBe(false);
    expect(press(key({ metaKey: true }), 3, false)).toBe(false);
    expect(press(key({ ctrlKey: true }), 4, false)).toBe(false);
    expect(press(key({ altKey: true }), 5, false)).toBe(false);
    expect(press(key({ shiftKey: true }), 6, false)).toBe(false);
    expect(press(key({ key: "a" }), 7, false)).toBe(false);
    expect(press(key(), 8, true)).toBe(false);
  });

  it("stays out of fields, buttons, links and editable text", () => {
    const { E } = field("input");
    class FakeEl {
      constructor(private tag: string) {}
      closest(s: string) { return s.split(",").map((x) => x.trim()).some((x) => x === this.tag || x === `[${this.tag}]`) ? this : null; }
    }
    (globalThis as { Element?: unknown }).Element = FakeEl;
    try {
      const press = createSpaceShortcut(() => "single");
      for (const tag of ["input", "textarea", "select", "button", "a", "contenteditable"]) {
        expect(press(key({ target: new FakeEl(tag) as unknown as EventTarget }), 1, false)).toBe(false);
      }
      expect(press(key({ target: new FakeEl("div") as unknown as EventTarget }), 2, false)).toBe(true);
    } finally {
      (globalThis as { Element?: unknown }).Element = E;
    }
  });

  it("double mode keeps the safer two-press rule", () => {
    const press = createSpaceShortcut(() => "double");
    expect(press(key(), 100, false)).toBe(false);
    expect(press(key(), 300, false)).toBe(true);
    expect(press(key(), 350, false)).toBe(false);
    expect(press(key(), 900, false)).toBe(false);
  });
});
