import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { PGlite } from "@electric-sql/pglite";
import { pgliteClient } from "@scout/rewind";
import { verifyWorkspaceSession } from "../src/account-routes.js";
import { Accounts } from "../src/accounts.js";
import { applyMigrations } from "../src/migrations.js";
import { createLimits } from "../src/ai/limits.js";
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

  it.each([
    { session: false, status: 401, charged: 0 },
    { session: true, status: 429, charged: 1 },
  ])("rejects an upgrade with $status before opening the provider", async ({ session, status, charged }) => {
    class FakeUp extends EventEmitter {
      readyState = 1; OPEN = 1;
      send() {}
      close() { this.emit("close"); }
    }
    const upstream = vi.fn(() => new FakeUp() as never);
    const budget = createLimits({ perIpPerMinute: 5, dailyCalls: 1 });
    expect(budget.check("existing-http-call")).toEqual({ ok: true });
    const verify = vi.fn(async (req: IncomingMessage, projectId: string | null) =>
      req.headers.cookie === "scout-session=test-workspace-session" && projectId === "workspace-test" ? "allowed" as const : "unauthenticated" as const,
    );
    const limit = vi.spyOn(budget, "check");
    server = createServer();
    server.on("error", () => {});
    const opts = { apiKey: "test-only", allowOrigin: () => true, connect: upstream, verify, limits: budget };
    attachListenRelay(server, opts);
    await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
    const port = (server.address() as AddressInfo).port;
    const rejected = (cookie?: string) => new Promise<number | string>((resolve) => {
      const client = new WebSocket(`ws://127.0.0.1:${port}/v1/ai/listen?project=workspace-test`, {
        origin: "http://scout.test", ...(cookie ? { headers: { cookie } } : {}),
      });
      client.on("unexpected-response", (_request, response) => { response.resume(); resolve(response.statusCode ?? 0); });
      client.on("open", () => { client.close(); resolve("upgraded"); });
      client.on("error", () => resolve("socket error"));
    });
    expect(await rejected(session ? "scout-session=test-workspace-session" : undefined)).toBe(status);
    expect(limit).toHaveBeenCalledTimes(charged);
    expect(upstream).not.toHaveBeenCalled();
  });


  it("checks the existing session cookie and workspace membership, including revocation", async () => {
    const lite = new PGlite();
    try {
      await applyMigrations(lite);
      const accounts = new Accounts(pgliteClient(lite));
      const user = "11111111-1111-4111-8111-111111111111";
      const projectId = await accounts.create(user, { requestId: user, accountType: "freelancer", name: "Ad inspiration", language: "en-IN", goal: "Find an idea" });
      const { token } = await accounts.startSession(user);
      const origin = "https://scout.test";
      const cookies = `__Host-scout-session=${token}`;
      expect(await verifyWorkspaceSession(accounts, origin, undefined, projectId)).toBe("unauthenticated");
      expect(await verifyWorkspaceSession(accounts, origin, cookies, "ws-00000000000000000000000000000000")).toBe("forbidden");
      expect(await verifyWorkspaceSession(accounts, origin, cookies, projectId)).toBe("allowed");
      await accounts.endSession(token);
      expect(await verifyWorkspaceSession(accounts, origin, cookies, projectId)).toBe("unauthenticated");
    } finally {
      await lite.close();
    }
  });

});
