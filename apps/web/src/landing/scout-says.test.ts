import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const idle: Array<() => void> = [];
vi.mock("../lib/voice", () => ({
  speakSmart: vi.fn(),
  stopSpeaking: vi.fn(),
  whenSpeechIdle: (run: () => void) => { idle.push(run); return () => { idle.splice(idle.indexOf(run), 1); }; },
}));
const { AUTO_SPEAK_MS, inTwoParts, speakAfterABeat } = await import("./StreetCharts");

describe("inTwoParts", () => {
  it("cuts after the first sentence and loses nothing", () => {
    const story = "Ek udaan bhari. Rating 4.5 hai। Chaliye, reel banate hain!";
    expect(inTwoParts(story)).toEqual(["Ek udaan bhari.", "Rating 4.5 hai। Chaliye, reel banate hain!"]);
    expect(inTwoParts("Ek hi line.")).toEqual(["Ek hi line."]);
  });
});

describe("speakAfterABeat", () => {
  let page: EventTarget;
  beforeEach(() => {
    vi.useFakeTimers();
    idle.length = 0;
    page = new EventTarget();
    vi.stubGlobal("window", page);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("speaks after a beat, once Scout's earlier line has ended, without a click", () => {
    const play = vi.fn();
    speakAfterABeat(play);
    vi.advanceTimersByTime(AUTO_SPEAK_MS - 1);
    expect(idle).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(play).not.toHaveBeenCalled(); // still waiting for quiet
    idle[0]!();
    expect(play).toHaveBeenCalledOnce();
  });
  it.each(["click", "keydown"])("stays quiet when the owner gets there first (%s)", (type) => {
    const play = vi.fn();
    speakAfterABeat(play);
    page.dispatchEvent(new Event(type));
    vi.advanceTimersByTime(AUTO_SPEAK_MS * 2);
    expect(idle).toHaveLength(0);
    expect(play).not.toHaveBeenCalled();
  });
});
