import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aiApi } from "../src/lib/api";
import { prefetchSpeech, speakSmart, stopSpeaking } from "../src/lib/voice";

vi.mock("../src/lib/api", () => ({
  aiApi: { speak: vi.fn() },
  ScoutApiError: Error,
  project: () => "test",
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const play = vi.fn<() => Promise<void>>();
const pause = vi.fn();
const spoken = vi.fn();
const revoke = vi.fn();
const create = vi.fn(() => "blob:scout-test");
const instances: FakeAudio[] = [];
class FakeAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  play = play;
  pause = pause;
  constructor(readonly src: string) { instances.push(this); }
}
class FakeUtterance {
  constructor(readonly text: string) {}
}
const speech = vi.mocked(aiApi.speak);
const clip = new Blob(["test"], { type: "audio/wav" });

beforeEach(() => {
  vi.resetAllMocks();
  instances.length = 0;
  play.mockResolvedValue(undefined);
  create.mockReturnValue("blob:scout-test");
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("window", { speechSynthesis: { cancel: vi.fn(), speak: spoken, getVoices: () => [] } });
  vi.spyOn(URL, "createObjectURL").mockImplementation(create);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);
});
afterEach(() => {
  stopSpeaking();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("speech playback ownership", () => {
  it("plays audio asked for ahead of time without asking again, once", async () => {
    speech.mockResolvedValue(clip);
    prefetchSpeech("Ek udaan bhari.", "hi-IN");
    prefetchSpeech("Ek udaan bhari.", "hi-IN");
    await speakSmart("Ek udaan bhari.", "hi-IN", true);
    expect(speech).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledTimes(1);
    await speakSmart("Ek udaan bhari.", "hi-IN", true);
    expect(speech).toHaveBeenCalledTimes(2);
  });

  it("does not play a late cloud response after the microphone stops speech", async () => {
    const pending = deferred<Blob>();
    speech.mockReturnValueOnce(pending.promise);
    const end = vi.fn();
    const reply = speakSmart("Old research", "en-IN", true, end);
    stopSpeaking();
    pending.resolve(clip);
    await reply;
    expect(play).not.toHaveBeenCalled();
    expect(spoken).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it("does not fall back to device speech when a cancelled cloud request rejects", async () => {
    const pending = deferred<Blob>();
    speech.mockReturnValueOnce(pending.promise);
    const reply = speakSmart("Old research", "en-IN", true);
    stopSpeaking();
    pending.reject(new Error("offline"));
    await reply;
    expect(spoken).not.toHaveBeenCalled();
  });

  it("a newer reply owns playback even if the old response arrives last", async () => {
    const old = deferred<Blob>();
    speech.mockReturnValueOnce(old.promise).mockResolvedValueOnce(clip);
    const a = speakSmart("Old", "en-IN", true);
    await speakSmart("New", "hi-IN", true);
    old.resolve(clip);
    await a;
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("releases active audio on interruption without invoking its completion callback", async () => {
    speech.mockResolvedValueOnce(clip);
    const end = vi.fn();
    await speakSmart("Reply", "en-IN", true, end);
    const ended = instances[0]!.onended;
    stopSpeaking();
    ended?.();
    expect(pause).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(end).not.toHaveBeenCalled();
  });

  it("releases failed autoplay and falls back for a current reply", async () => {
    speech.mockResolvedValueOnce(clip);
    play.mockRejectedValueOnce(new Error("autoplay blocked"));
    await speakSmart("Reply", "en-IN", true);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(spoken).toHaveBeenCalledTimes(1);
  });

  it("does not fall back if playback rejection arrives after interruption", async () => {
    const starting = deferred<void>();
    play.mockReturnValueOnce(starting.promise);
    speech.mockResolvedValueOnce(clip);
    const reply = speakSmart("Reply", "en-IN", true);
    await Promise.resolve();
    expect(play).toHaveBeenCalledTimes(1);
    stopSpeaking();
    starting.reject(new Error("play interrupted"));
    await reply;
    expect(spoken).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledTimes(1);
  });

  it("reports when playback fails before reaching the end", async () => {
    speech.mockResolvedValueOnce(clip);
    const end = vi.fn();
    await speakSmart("Reply", "en-IN", true, end);
    instances[0]!.onerror?.();
    expect(end).toHaveBeenCalledWith(false);
  });

  it("still completes an ordinary server reply exactly once", async () => {
    speech.mockResolvedValueOnce(clip);
    const end = vi.fn();
    await speakSmart("Reply", "en-IN", true, end);
    const ended = instances[0]!.onended;
    ended?.();
    ended?.();
    expect(play).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledExactlyOnceWith(true);
  });
});

it("aborts displaced prefetch and ignores even a non-cooperative late reply", async () => {
  vi.useFakeTimers();
  try {
    const late = deferred<Blob>();
    speech.mockReturnValue(late.promise);
    prefetchSpeech("A", "hi-IN");
    prefetchSpeech("B", "hi-IN");
    expect(speech.mock.calls[0]![2]?.aborted).toBe(true);
    const end = vi.fn();
    const pending = speakSmart("B", "hi-IN", true, end);
    vi.advanceTimersByTime(31000);
    expect(speech.mock.calls[1]![2]?.aborted).toBe(true);
    expect(end).toHaveBeenCalledWith(false);
    late.resolve(clip);
    await pending;
    expect(play).not.toHaveBeenCalled();
    expect(spoken).not.toHaveBeenCalled();
  } finally { vi.useRealTimers(); }
});
