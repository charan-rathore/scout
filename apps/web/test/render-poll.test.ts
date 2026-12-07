import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderJobView } from "../src/lib/api";
import { pollRenderJob } from "../src/lib/render-poll";

const done: RenderJobView = {
  id: "render-1", status: "done", step: null, progress: 100, durationSeconds: 30, error: null,
};

describe("render polling", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps one request in flight and stops after a terminal response", async () => {
    const pending = Promise.withResolvers<{ job: RenderJobView }>();
    const read = vi.fn(() => pending.promise);
    const publish = vi.fn();
    pollRenderJob(read, publish);

    await vi.advanceTimersByTimeAsync(8000);
    expect(read).toHaveBeenCalledTimes(1);
    pending.resolve({ job: done });
    await vi.advanceTimersByTimeAsync(8000);
    expect(publish).toHaveBeenCalledExactlyOnceWith(done);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("retries a failed poll and ignores an in-flight result after cleanup", async () => {
    const pending = Promise.withResolvers<{ job: RenderJobView }>();
    const read = vi.fn((_signal: AbortSignal) => pending.promise)
      .mockRejectedValueOnce(new Error("temporary connection failure"));
    const publish = vi.fn();
    const stop = pollRenderJob(read, publish);

    await vi.advanceTimersByTimeAsync(4000);
    expect(read).toHaveBeenCalledTimes(2);
    stop();
    expect(read.mock.calls[1]?.[0].aborted).toBe(true);
    pending.resolve({ job: done });
    await vi.advanceTimersByTimeAsync(8000);
    expect(publish).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledTimes(2);
  });
});
