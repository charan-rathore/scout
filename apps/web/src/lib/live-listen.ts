import { currentWorkspace } from "./accounts";

/**
 * Live words from Sarvam's realtime model while the owner speaks: the mic is turned into 16 kHz, 16-bit mono PCM in an
 * AudioWorklet and streamed to the API's relay (`/v1/ai/listen`), which holds the key. Partials arrive in a few hundred
 * milliseconds and Sarvam's own VAD handles a noisy shop. Where the relay isn't there (the Vercel build), `openLiveListen`
 * resolves to null fast and the recorder uses rolling clips instead. The answer is remembered for the page's life.
 */
const BASE = (import.meta.env.VITE_SCOUT_API as string | undefined) ?? "";
let available: boolean | null = null;

const WORKLET = `
class Pcm16 extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.ratio = sampleRate / 16000; this.acc = 0; this.sum = 0; this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i]; this.n++; this.acc += 1;
      if (this.acc >= this.ratio) {
        const v = Math.max(-1, Math.min(1, this.sum / this.n));
        this.buf.push(v < 0 ? v * 0x8000 : v * 0x7fff);
        this.acc -= this.ratio; this.sum = 0; this.n = 0;
      }
    }
    if (this.buf.length >= 1600) { // 100 ms at 16 kHz
      const out = new Int16Array(this.buf.splice(0, 1600));
      this.port.postMessage(out.buffer, [out.buffer]);
    }
    return true;
  }
}
registerProcessor("pcm16", Pcm16);`;

export interface LiveListen { stop: () => void }

const wsUrl = (lang: string, projectId: string) => {
  const u = new URL(`${BASE}/v1/ai/listen`, location.href);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  u.searchParams.set("lang", lang);
  u.searchParams.set("project", projectId);
  return u.toString();
};

export async function openLiveListen(stream: MediaStream, lang: "hi-IN" | "en-IN", on: { partial: (t: string) => void; final: (t: string) => void }): Promise<LiveListen | null> {
  if (available === false || typeof AudioWorkletNode === "undefined" || typeof WebSocket === "undefined") return null;
  const workspace = currentWorkspace();
  if (!workspace) return null;
  let ws: WebSocket;
  try { ws = new WebSocket(wsUrl(lang, workspace.projectId)); } catch { available = false; return null; }
  ws.binaryType = "arraybuffer";
  const opened = await new Promise<boolean>((r) => {
    const t = setTimeout(() => r(false), 2500);
    ws.onopen = () => { clearTimeout(t); r(true); };
    ws.onerror = () => { clearTimeout(t); r(false); };
  });
  if (!opened) {
    available = false;
    try { ws.close(); } catch { /* never opened */ }
    return null;
  }
  available = true;
  const ctx = new AudioContext();
  const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
  try {
    await ctx.audioWorklet.addModule(url);
  } catch {
    URL.revokeObjectURL(url);
    ws.close();
    void ctx.close();
    return null;
  }
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(ctx, "pcm16");
  ctx.createMediaStreamSource(stream).connect(node);
  node.port.onmessage = (e) => { if (ws.readyState === WebSocket.OPEN) ws.send(e.data as ArrayBuffer); };
  const finals: string[] = [];
  ws.onmessage = (e) => {
    let m: { type?: string; text?: string };
    try { m = JSON.parse(String(e.data)); } catch { return; }
    if (m.type === "partial" && m.text) on.partial([...finals, m.text].join(" "));
    if (m.type === "final" && m.text) { finals.push(m.text); on.final(finals.join(" ")); }
  };
  let stopped = false;
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      node.port.onmessage = null;
      try { node.disconnect(); } catch { /* already */ }
      void ctx.close();
      try { if (ws.readyState === WebSocket.OPEN) ws.send("end"); } catch { /* closing */ }
      setTimeout(() => { try { ws.close(); } catch { /* closed */ } }, 600); // let the last final arrive
    },
  };
}
