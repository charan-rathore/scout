import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachListenRelay, readSarvamEvent, sarvamUrl } from "../src/listen-relay.js";

describe("Sarvam realtime relay", () => {
  it("reads partials, finals, speech start and errors, whatever the text field is called", () => {
    expect(readSarvamEvent(JSON.stringify({ event: "transcript.partial", text: " ajanta " }))).toEqual({ type: "partial", text: "ajanta" });
    expect(readSarvamEvent(JSON.stringify({ type: "transcript.final", data: { transcript: "Ajanta Sweets" } }))).toEqual({ type: "final", text: "Ajanta Sweets" });
    expect(readSarvamEvent(JSON.stringify({ event: "vad.speech_start" }))).toEqual({ type: "speech" });
    expect(readSarvamEvent(JSON.stringify({ event: "error", message: "bad key" }))).toEqual({ type: "error", message: "bad key" });
    expect(readSarvamEvent(JSON.stringify({ event: "transcript.partial", text: "  " }))).toBeNull();
    expect(readSarvamEvent("not json")).toBeNull();
  });
  it("asks for saaras:v4 at 16 kHz with fast partials", () => {
    const u = new URL(sarvamUrl("hi-IN"));
    expect(u.searchParams.get("model")).toBe("saaras:v4");
    expect(u.searchParams.get("sample_rate")).toBe("16000");
    expect(u.searchParams.get("stream_type")).toBe("fast");
    expect(JSON.parse(u.searchParams.get("keyterms")!)).toContain("ads");
  });

  let server: ReturnType<typeof createServer> | undefined;
  afterEach(() => server?.close());

  it("streams audio up as base64 and partials back, and refuses other origins", async () => {
    const sent: string[] = [];
    class FakeUp extends EventEmitter {
      readyState = 1; OPEN = 1;
      send(m: string) { sent.push(m); const e = JSON.parse(m); if (e.event === "audio_input") this.emit("message", Buffer.from(JSON.stringify({ event: "transcript.partial", text: `heard ${sent.length}` }))); }
      close() { this.emit("close"); }
    }
    let key = "";
    server = createServer();
    attachListenRelay(server, { apiKey: "k1", allowOrigin: (o) => o === "http://ok.test", connect: (_u, k) => { key = k; const f = new FakeUp(); setTimeout(() => f.emit("open"), 0); return f as never; } });
    await new Promise<void>((r) => server!.listen(0, r));
    const port = (server.address() as AddressInfo).port;

    const bad = new WebSocket(`ws://127.0.0.1:${port}/v1/ai/listen?lang=hi-IN`, { origin: "http://evil.test" });
    const badErr = await new Promise<string>((r) => bad.on("unexpected-response", (_q, res) => r(String(res.statusCode))));
    expect(badErr).toBe("403");

    const ws = new WebSocket(`ws://127.0.0.1:${port}/v1/ai/listen?lang=hi-IN`, { origin: "http://ok.test" });
    await new Promise((r) => ws.on("open", r));
    const got = new Promise<string>((r) => ws.on("message", (d) => r(d.toString())));
    ws.send(Buffer.from([1, 2, 3, 4]));
    expect(JSON.parse(await got)).toEqual({ type: "partial", text: "heard 1" });
    expect(key).toBe("k1");
    expect(JSON.parse(sent[0]!)).toEqual({ event: "audio_input", audio: Buffer.from([1, 2, 3, 4]).toString("base64") });
    ws.close();
  });
});
