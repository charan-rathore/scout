import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { weeklyMoveLive } from "../src/lib/api";

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("localStorage", { getItem: () => "ws-test" }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("weekly move browser deadlines", () => {
  it("rejects a stalled paid lookup after initial progress without starting a second request", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(new TextEncoder().encode('data: {"type":"step","step":"locate","state":"start"}\n\n')); },
    });
    const send = vi.fn(async () => new Response(body));
    vi.stubGlobal("fetch", send);
    const steps = vi.fn();
    const outcome = vi.fn();
    void weeklyMoveLive("Test shop, Test Area", steps).then(outcome, outcome);
    await vi.advanceTimersByTimeAsync(100_000);
    expect(steps).toHaveBeenCalledOnce();
    expect(outcome).toHaveBeenCalledWith(expect.objectContaining({ status: 504 }));
    expect(send).toHaveBeenCalledOnce();
  });
});

it("settles at the first terminal event even if the socket never closes", async () => {
  const cancel = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode('{"type":"error","code":"budget_exceeded","message":"Stop"}\n{"type":"step","step":"street","state":"start"}\n'));
    }, cancel,
  });
  vi.stubGlobal("fetch", async () => new Response(body));
  const step = vi.fn();
  await expect(weeklyMoveLive("shop", step)).rejects.toMatchObject({ status: 429 });
  expect(step).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledOnce();
});
