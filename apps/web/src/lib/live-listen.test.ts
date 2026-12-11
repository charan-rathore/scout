import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openLiveListen } from "./live-listen";
import { openWorkspace } from "./accounts";

class Socket {
  static OPEN = 1;
  static latest: Socket;
  readyState = 1;
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onerror?: () => void;
  onclose?: () => void;
  constructor() { Socket.latest = this; }
  emit(type: string) { this.onmessage?.({ data: JSON.stringify({ type }) }); }
  send() {}
  close() { this.readyState = 3; this.onclose?.(); }
}

beforeEach(() => {
  vi.stubGlobal("location", { href: "https://scout.test/app" });
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal("AudioContext", class {
    audioWorklet = { addModule: async () => {} };
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    async close() {}
  });
  vi.stubGlobal("AudioWorkletNode", class { port = { onmessage: null }; disconnect() {} });
  openWorkspace({ projectId: "ws-test", name: "Test", sourceLink: null, language: "en-IN", goal: "Test" });
});
afterEach(() => { vi.unstubAllGlobals(); openWorkspace(undefined); });

function listen(failed = vi.fn()) {
  const pending = openLiveListen({} as MediaStream, "en-IN", { partial: vi.fn(), final: vi.fn(), failed } as Parameters<typeof openLiveListen>[2]);
  const socket = Socket.latest;
  socket.onopen?.();
  return { pending, socket, failed };
}

describe("live caption recovery", () => {
  it("does not select the relay if upstream rejects after the browser handshake", async () => {
    const { pending, socket, failed } = listen();
    await Promise.resolve();
    socket.emit("error");
    socket.close();
    expect(await pending).toBeNull();
    expect(failed).not.toHaveBeenCalled();
  });

  it("restores fallback exactly once if a ready relay later closes", async () => {
    const { pending, socket, failed } = listen();
    await Promise.resolve();
    socket.emit("ready");
    expect(await pending).not.toBeNull();
    socket.close();
    socket.emit("error");
    expect(failed).toHaveBeenCalledOnce();
  });
});
