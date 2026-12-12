/**
 * Live listening through Sarvam's realtime speech-to-text (saaras:v4), the engine behind Sarvam's own dictation app.
 * The browser streams 16 kHz, 16-bit mono PCM to `wss://<api>/v1/ai/listen?lang=hi-IN`; this relay holds the Sarvam
 * key, opens Sarvam's socket, and sends back `{type:"partial"|"final"|"speech"|"error", text?}` as the owner speaks.
 * Sarvam's server-side VAD decides turn ends, which copes with street noise better than a fixed level meter.
 *
 * Why a relay: a browser can reach Sarvam directly only by putting the raw key in the WebSocket handshake.
 * Serverless functions (Vercel) cannot hold a socket, so this runs where the API is a long-lived process (Docker,
 * any VM). Where it is missing, the client falls back to rolling 4.5 s clips through POST /v1/ai/transcribe.
 *
 * Limits: one open session per address, 12 per minute, 90 s each, same-origin or allowed origins only.
 */
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket as WsSocket, type RawData } from "ws";
import type { Limits } from "./ai/limits.js";

export const SARVAM_REALTIME = "wss://api.sarvam.ai/speech-to-text-realtime/ws";
const LANGS = new Set(["hi-IN", "en-IN", "auto"]);

export interface RelayEvent { type: "ready" | "partial" | "final" | "speech" | "error"; text?: string; message?: string }

/** One Sarvam server event in the shape the browser gets, or null to drop it. Tolerant of field names. Pure, tested. */
export function readSarvamEvent(raw: string): RelayEvent | null {
  let e: Record<string, unknown>;
  try { e = JSON.parse(raw) as Record<string, unknown>; } catch { return null; }
  const kind = String(e.event ?? e.type ?? "");
  const data = (e.data && typeof e.data === "object" ? e.data : {}) as Record<string, unknown>;
  const text = [e.text, e.transcript, data.transcript, data.text].find((x): x is string => typeof x === "string");
  if (kind === "transcript.partial") return text?.trim() ? { type: "partial", text: text.trim() } : null;
  if (kind === "transcript.final") return { type: "final", text: (text ?? "").trim() };
  if (kind === "vad.speech_start") return { type: "speech" };
  if (kind === "session.begin") return { type: "ready" };
  if (kind === "error") return { type: "error", message: String(e.message ?? data.message ?? "Sarvam error") };
  return null;
}

/**
 * Words Scout's owners say that a general model mishears. Measured 2026-12-11 on production: Indian-English "My bakery
 * ... who runs ads near my shop" came back as "My daughter ... who runs Aaj Neham my shop". saaras:v4 takes up to 50
 * keyterms to bias recognition toward them.
 */
export const KEYTERMS = ["ads", "bakery", "kirana", "mithai", "dukaan", "reel", "Instagram", "WhatsApp", "Google Maps", "reviews", "promote", "offer", "Diwali", "customers", "Scout"];

export const sarvamUrl = (lang: string) =>
  `${SARVAM_REALTIME}?${new URLSearchParams({ language_code: lang, model: "saaras:v4", stream_type: "fast", mode: "codemix", sample_rate: "16000", encoding: "linear16", silence_duration_ms: "900", keyterms: JSON.stringify(KEYTERMS) })}`;

export interface RelayOpts {
  apiKey: string;
  allowOrigin: (origin: string | undefined) => boolean;
  verify?: (req: IncomingMessage, projectId: string | null) => Promise<"allowed" | "unauthenticated" | "forbidden">;
  limits?: Limits;
  /** Opens the upstream socket; tests pass a fake. */
  connect?: (url: string, key: string) => WebSocket | WsSocket;
  maxMs?: number;
  log?: { warn: (o: unknown, m?: string) => void };
}

export function attachListenRelay(server: Server, o: RelayOpts) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const open = new Map<string, number>();
  const recent = new Map<string, number[]>();
  const maxMs = o.maxMs ?? 90_000;
  // Only an explicitly injected fake may run without the production admission checks.
  if (!o.connect && (!o.verify || !o.limits)) throw new Error("Live listening requires workspace verification and AI limits.");
  const connect = o.connect ?? ((url: string, key: string) => new WsSocket(url, [`api-subscription-key.${key}`]));

  async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname !== "/v1/ai/listen") return; // not ours: leave it to anyone else listening
    const ip = req.socket.remoteAddress ?? "?";
    const refuse = (code: number, why: string) => {
      if (!socket.destroyed) socket.end(`HTTP/1.1 ${code} ${why}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    if (!o.allowOrigin(req.headers.origin)) return refuse(403, "Forbidden");
    const lang = url.searchParams.get("lang") ?? "hi-IN";
    if (!LANGS.has(lang)) return refuse(400, "Bad Request");
    try {
      const verdict = await o.verify?.(req, url.searchParams.get("project"));
      if (verdict === "unauthenticated") return refuse(401, "Unauthorized");
      if (verdict === "forbidden") return refuse(403, "Forbidden");
      const allowance = await o.limits?.check(ip);
      if (allowance && !allowance.ok) return refuse(429, "Too Many Requests");
    } catch (err) {
      o.log?.warn({ err }, "live listening admission failed");
      return refuse(503, "Service Unavailable");
    }
    if (socket.destroyed) return;
    const now = Date.now();
    const times = (recent.get(ip) ?? []).filter((t) => now - t < 60_000);
    if ((open.get(ip) ?? 0) >= 1 || times.length >= 12) return refuse(429, "Too Many Requests");
    recent.set(ip, [...times, now]);
    if (recent.size > 5000) recent.clear();

    wss.handleUpgrade(req, socket, head, (client) => {
      open.set(ip, (open.get(ip) ?? 0) + 1);
      const up = connect(sarvamUrl(lang), o.apiKey) as WsSocket;
      const send = (e: RelayEvent) => client.readyState === client.OPEN && client.send(JSON.stringify(e));
      const queued: string[] = [];
      let closed = false;
      const close = (why?: string) => {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        open.set(ip, Math.max(0, (open.get(ip) ?? 1) - 1));
        if (why) send({ type: "error", message: why });
        try { if (up.readyState === up.OPEN) up.send(JSON.stringify({ event: "end" })); up.close(); } catch { /* gone */ }
        try { client.close(); } catch { /* gone */ }
      };
      const timer = setTimeout(() => close("Listening stopped after 90 seconds."), maxMs);

      up.on("open", () => { for (const m of queued.splice(0)) up.send(m); });
      up.on("message", (data: RawData) => {
        const e = readSarvamEvent(data.toString());
        if (e) send(e);
      });
      up.on("error", (err: Error) => { o.log?.warn({ err }, "sarvam realtime failed"); close("Sarvam couldn't be reached."); });
      up.on("close", () => close());

      client.on("message", (data: RawData, isBinary: boolean) => {
        if (!isBinary) {
          // the browser says it's done talking: ask Sarvam to finalise what it has
          if (data.toString() === "end" && up.readyState === up.OPEN) up.send(JSON.stringify({ event: "flush" }));
          return;
        }
        const buf = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data as ArrayBuffer);
        const m = JSON.stringify({ event: "audio_input", audio: buf.toString("base64") });
        if (up.readyState === up.OPEN) up.send(m);
        else if (queued.length < 50) queued.push(m); // the first ~2 s while Sarvam's socket opens
      });
      client.on("close", () => close());
      client.on("error", () => close());
    });
  }
  server.on("upgrade", (req, socket, head) => {
    void upgrade(req, socket, head).catch((err) => {
      o.log?.warn({ err }, "live listening upgrade failed");
      socket.destroy();
    });
  });
  return wss;
}
