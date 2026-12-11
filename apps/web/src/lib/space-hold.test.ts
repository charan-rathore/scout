import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSpaceHold } from "./space-shortcut";

const key = (_type: "down" | "up", extra: Partial<KeyboardEvent> = {}) =>
  ({ key: " ", repeat: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, target: null, preventDefault: vi.fn(), ...extra }) as unknown as KeyboardEvent;

describe("hold Space to talk", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts listening after a hold and finishes only when Space is released", () => {
    const calls: string[] = [];
    const space = createSpaceHold({ onHoldStart: () => calls.push("start"), onHoldEnd: () => calls.push("end"), onTap: () => calls.push("tap") });
    space.down(key("down"), 0, false);
    vi.advanceTimersByTime(300);
    space.down(key("down", { repeat: true }), 400, false); // auto-repeat while held changes nothing
    vi.advanceTimersByTime(5000); // a long pause mid-sentence: still listening
    expect(calls).toEqual(["start"]);
    space.up(key("up"), 5400);
    expect(calls).toEqual(["start", "end"]);
  });

  it("keeps the press when listening moves focus onto a button", () => {
    const end = vi.fn();
    const space = createSpaceHold({ onHoldStart: vi.fn(), onHoldEnd: end, onTap: vi.fn() });
    space.down(key("down"), 0, false);
    vi.advanceTimersByTime(300);
    const onButton = { closest: () => ({}) } as unknown as EventTarget;
    const repeat = key("down", { repeat: true, target: onButton });
    const release = key("up", { target: onButton });
    space.down(repeat, 400, false);
    space.up(release, 900);
    expect(repeat.preventDefault).toHaveBeenCalled(); // so the button is not clicked on release
    expect(release.preventDefault).toHaveBeenCalled();
    expect(end).toHaveBeenCalledOnce();
  });

  it("treats a quick press as a tap", () => {
    const calls: string[] = [];
    const space = createSpaceHold({ onHoldStart: () => calls.push("start"), onHoldEnd: () => calls.push("end"), onTap: () => calls.push("tap") });
    space.down(key("down"), 0, false);
    vi.advanceTimersByTime(100);
    space.up(key("up"), 100);
    vi.advanceTimersByTime(1000);
    expect(calls).toEqual(["tap"]);
  });

  it("ignores Space while a dialog is open", () => {
    const start = vi.fn();
    const space = createSpaceHold({ onHoldStart: start, onHoldEnd: vi.fn(), onTap: vi.fn() });
    expect(space.down(key("down"), 0, true)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(start).not.toHaveBeenCalled();
  });
});

describe("Scout's own voice controls keep Space", () => {
  class FakeElement {
    constructor(private matches: (sel: string) => boolean) {}
    closest(sel: string) { return this.matches(sel) ? this : null; }
  }
  const g = globalThis as { Element?: unknown };
  let saved: unknown;
  beforeEach(() => { saved = g.Element; g.Element = FakeElement; });
  afterEach(() => { g.Element = saved; });

  it("treats Space on the bird or End voice as the voice key, not a click", async () => {
    const { spaceIsOurs } = await import("./space-shortcut");
    const voiceButton = new FakeElement((sel) => sel === "[data-space-ok]" || sel.includes("button"));
    const plainButton = new FakeElement((sel) => sel !== "[data-space-ok]" && sel.includes("button"));
    expect(spaceIsOurs(key("down", { target: voiceButton as unknown as EventTarget }))).toBe(true);
    expect(spaceIsOurs(key("down", { target: plainButton as unknown as EventTarget }))).toBe(false);
  });

  it("double Space started from the bird is not cancelled by focus landing on End voice", () => {
    const taps: number[] = [];
    const space = createSpaceHold({ onHoldStart: vi.fn(), onHoldEnd: vi.fn(), onTap: (now) => taps.push(now) });
    const endVoice = new FakeElement((sel) => sel === "[data-space-ok]" || sel.includes("button")) as unknown as EventTarget;
    const up1 = key("up", { target: endVoice });
    space.down(key("down", { target: endVoice }), 0, false);
    space.up(up1, 80);
    const up2 = key("up", { target: endVoice });
    space.down(key("down", { target: endVoice }), 200, false);
    space.up(up2, 260);
    expect(taps).toEqual([80, 260]);
    expect(up2.preventDefault).toHaveBeenCalled(); // the browser never turns it into a click on End voice
  });
});
