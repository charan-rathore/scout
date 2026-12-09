import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_QUIET_TURNS, MAX_TURNS, afterTurn, createSessionGuard, endNotice, isQuietError, mayReopen, startConversation } from "../src/lib/voice-session";

describe("continuous turns", () => {
  it("keeps going after a spoken turn and resets the quiet count", () => {
    const step = afterTurn({ turns: 2, quiet: 1 }, "said");
    expect(step.conversation).toEqual({ turns: 3, quiet: 0 });
    expect(step.reason).toBeUndefined();
  });
  it("stops after the turn cap, never loops forever", () => {
    let c = startConversation();
    let turns = 0;
    for (;;) {
      const s = afterTurn(c, "said");
      turns++;
      if (!s.conversation) { expect(s.reason).toBe("turn-limit"); break; }
      c = s.conversation;
      if (turns > 100) throw new Error("did not stop");
    }
    expect(turns).toBe(MAX_TURNS);
  });
  it("stops when the owner goes quiet, after a retry", () => {
    let s = afterTurn(startConversation(), "quiet");
    expect(s.conversation).toEqual({ turns: 0, quiet: 1 });
    for (let i = 1; i < MAX_QUIET_TURNS; i++) s = afterTurn(s.conversation!, "quiet");
    expect(s).toEqual({ conversation: null, reason: "quiet" });
  });
  it("a failed turn ends the conversation at once", () => {
    expect(afterTurn(startConversation(), "error")).toEqual({ conversation: null, reason: "error" });
  });
  it("tells the owner how to resume", () => {
    for (const r of ["quiet", "turn-limit", "error"] as const) expect(endNotice(r)).toMatch(/tap the mic/i);
  });
  it("reopens only when nothing else owns the mic or the screen", () => {
    const ok = { visible: true, busy: false, listening: false, transcribing: false, replyPending: false };
    expect(mayReopen(ok)).toBe(true);
    for (const k of ["busy", "listening", "transcribing", "replyPending"] as const) expect(mayReopen({ ...ok, [k]: true })).toBe(false);
    expect(mayReopen({ ...ok, visible: false })).toBe(false);
  });
});

describe("mic session guard", () => {
  it("allows one session at a time", () => {
    const g = createSessionGuard();
    const t = g.begin();
    expect(t).not.toBeNull();
    expect(g.begin()).toBeNull();
    g.end();
    expect(g.begin()).not.toBeNull();
  });
  it("marks a session stale after cancel so it must release the mic and stay silent", () => {
    const g = createSessionGuard();
    const t = g.begin()!;
    expect(g.isStale(t)).toBe(false);
    g.cancel();
    expect(g.isStale(t)).toBe(true);
    expect(g.begin()).toBeNull(); // still owns the mic until it releases it
    g.end();
    const next = g.begin()!;
    expect(g.isStale(next)).toBe(false);
  });
});

describe("speech idle gate (mic reopens only after our own voice stops)", () => {
  let cancelled = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    cancelled = 0;
    const utterances: Array<{ onend?: () => void }> = [];
    (globalThis as any).window = {
      speechSynthesis: { speak: (u: any) => utterances.push(u), cancel: () => { cancelled++; }, getVoices: () => [] },
    };
    (globalThis as any).SpeechSynthesisUtterance = class { lang = ""; rate = 1; voice = null; onend: any; onerror: any; constructor(public text: string) {} };
    (globalThis as any).__utterances = utterances;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).window;
    delete (globalThis as any).SpeechSynthesisUtterance;
  });
  it("waits while a reply is playing, then fires once after a short settle", async () => {
    const v = await import("../src/lib/voice");
    v.speak("namaste", "hi-IN");
    expect(v.isSpeaking()).toBe(true);
    const cb = vi.fn();
    v.whenSpeechIdle(cb);
    vi.advanceTimersByTime(5000);
    expect(cb).not.toHaveBeenCalled();
    (globalThis as any).__utterances[0].onend();
    expect(v.isSpeaking()).toBe(false);
    vi.advanceTimersByTime(100);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(cb).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("fires after the settle when nothing is playing, and can be cancelled", async () => {
    const v = await import("../src/lib/voice");
    const a = vi.fn();
    const b = vi.fn();
    v.whenSpeechIdle(a);
    const cancel = v.whenSpeechIdle(b);
    cancel();
    vi.advanceTimersByTime(400);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });
  it("a new reply that replaces the old one keeps the gate closed", async () => {
    const v = await import("../src/lib/voice");
    v.speak("one", "hi-IN");
    const cb = vi.fn();
    v.whenSpeechIdle(cb);
    v.speak("two", "hi-IN"); // cancels "one", starts "two"
    (globalThis as any).__utterances[0].onend?.(); // late end of the cancelled reply must not open the gate
    vi.advanceTimersByTime(1000);
    expect(cb).not.toHaveBeenCalled();
    (globalThis as any).__utterances[1].onend();
    vi.advanceTimersByTime(400);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("stopping speech opens the gate", async () => {
    const v = await import("../src/lib/voice");
    v.speak("one", "hi-IN");
    const cb = vi.fn();
    v.whenSpeechIdle(cb);
    v.stopSpeaking();
    vi.advanceTimersByTime(400);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe("recognition errors", () => {
  it("treats plain silence and our own abort as quiet turns, everything else as a failure", () => {
    expect(isQuietError("no-speech")).toBe(true);
    expect(isQuietError("aborted")).toBe(true);
    for (const c of ["not-allowed", "service-not-allowed", "audio-capture", "network", "language-not-supported"]) expect(isQuietError(c)).toBe(false);
  });
});

describe("speech watchdog (a reply whose end event never arrives must not stall the mic)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    const utterances: any[] = [];
    (globalThis as any).window = { speechSynthesis: { speak: (u: any) => utterances.push(u), cancel: () => {}, getVoices: () => [] } };
    (globalThis as any).SpeechSynthesisUtterance = class { onend: any; onerror: any; constructor(public text: string) {} };
    (globalThis as any).__utterances = utterances;
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as any).window;
    delete (globalThis as any).SpeechSynthesisUtterance;
  });
  it("deadline grows with the text and is capped at 30 s", async () => {
    const v = await import("../src/lib/voice");
    expect(v.speechDeadlineMs("hi")).toBeLessThan(v.speechDeadlineMs("x".repeat(100)));
    expect(v.speechDeadlineMs("x".repeat(5000))).toBe(30_000);
  });
  it("opens the idle gate at the deadline when onend never fires", async () => {
    const v = await import("../src/lib/voice");
    v.speak("namaste", "hi-IN");
    const cb = vi.fn();
    v.whenSpeechIdle(cb);
    vi.advanceTimersByTime(v.speechDeadlineMs("namaste") - 100);
    expect(cb).not.toHaveBeenCalled();
    expect(v.isSpeaking()).toBe(true);
    vi.advanceTimersByTime(100 + 400);
    expect(v.isSpeaking()).toBe(false);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("a replaced reply gets its own deadline; the old one cannot end it early", async () => {
    const v = await import("../src/lib/voice");
    const longText = "y".repeat(120);
    v.speak("one", "hi-IN");
    v.speak(longText, "hi-IN");
    const cb = vi.fn();
    v.whenSpeechIdle(cb);
    vi.advanceTimersByTime(v.speechDeadlineMs("one") + 500);
    expect(cb).not.toHaveBeenCalled();
    vi.advanceTimersByTime(v.speechDeadlineMs(longText));
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
