/**
 * Talk to Scout as one live call (VOICE-RT): the browser connects straight to OpenAI's speech-to-speech model over WebRTC with
 * a short-lived key from Scout's API. The model listens, answers and starts research through tools; `CallBrain` runs them.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { aiApi, ScoutApiError } from "./api";
import { CallBrain, type CallHandlers, type CallView, type EndReason } from "./realtime-call";
import { voiceErrorMessage, type VoiceLang } from "./voice-text";

export type { CallView, ToolResult } from "./realtime-call";

export interface CallStart {
  lang: VoiceLang;
  research?: { title: string };
  /** The call guides a setup screen instead of researching. */
  guide?: { screen: "role" | "setup" | "steps"; accountType?: "business" | "freelancer" | "agency" };
  /** Read once the line is open; Scout speaks first, from this. */
  opening?: () => string;
  /** Started by the page, not a tap on it: if the browser refuses mic or sound, end quietly as `blocked`. */
  auto?: boolean;
}

const CALLS_URL = "https://api.openai.com/v1/realtime/calls";

/** Waits for ICE gathering so the offer carries candidates, but never longer than `ms`. */
const iceGathered = (peer: RTCPeerConnection, ms = 1500) =>
  new Promise<void>((resolve) => {
    if (peer.iceGatheringState === "complete") return resolve();
    const done = () => { peer.removeEventListener("icegatheringstatechange", check); clearTimeout(t); resolve(); };
    const check = () => { if (peer.iceGatheringState === "complete") done(); };
    const t = setTimeout(done, ms);
    peer.addEventListener("icegatheringstatechange", check);
  });

interface Line {
  send: (event: object) => void;
  close: () => void;
}

async function dial(secret: string, mic: MediaStream, audio: HTMLAudioElement, on: { open: () => void; event: (e: { type: string }) => void; closed: () => void; remote: (s: MediaStream) => void; refused: () => boolean }): Promise<Line> {
  const peer = new RTCPeerConnection();
  for (const track of mic.getAudioTracks()) peer.addTrack(track, mic);
  peer.ontrack = (e) => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    audio.srcObject = stream;
    // A browser may refuse sound without a tap. A call that started by itself gives up; any other gets sound on the next tap.
    void audio.play().catch((error: Error) => {
      if (error.name === "NotAllowedError" && on.refused()) return;
      addEventListener("pointerdown", () => void audio.play().catch(() => undefined), { once: true });
    });
    on.remote(stream);
  };
  const channel = peer.createDataChannel("oai-events");
  channel.addEventListener("open", on.open);
  channel.addEventListener("close", on.closed);
  channel.addEventListener("message", (m) => {
    try { on.event(JSON.parse(String(m.data)) as { type: string }); } catch { /* not an event */ }
  });
  peer.addEventListener("connectionstatechange", () => {
    if (peer.connectionState === "failed" || peer.connectionState === "closed") on.closed();
  });
  await peer.setLocalDescription(await peer.createOffer());
  await iceGathered(peer);
  const res = await fetch(CALLS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/sdp" },
    body: peer.localDescription?.sdp ?? "",
  });
  if (!res.ok) {
    peer.close();
    throw new Error(`Scout's live voice couldn't connect (${res.status}). Try again, or chat with Scout.`);
  }
  await peer.setRemoteDescription({ type: "answer", sdp: await res.text() });
  return {
    send: (event) => { if (channel.readyState === "open") channel.send(JSON.stringify(event)); },
    close: () => {
      channel.close();
      peer.close();
    },
  };
}

/** Loudness of the owner's mic and Scout's voice (0..1, the louder of the two), every frame, without re-rendering. */
function meter(onLevel: (v: number) => void) {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return { add: (_s: MediaStream) => {}, stop: () => {} };
  const ctx = new Ctx();
  const analysers: AnalyserNode[] = [];
  const buf = new Uint8Array(512);
  let frame = 0;
  const tick = () => {
    let peak = 0;
    for (const a of analysers) {
      a.getByteTimeDomainData(buf);
      let sum = 0;
      for (const b of buf) sum += ((b - 128) / 128) ** 2;
      peak = Math.max(peak, Math.sqrt(sum / buf.length));
    }
    onLevel(Math.min(1, peak * 6));
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return {
    add(stream: MediaStream) {
      const a = ctx.createAnalyser();
      a.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(a);
      analysers.push(a);
    },
    stop() {
      cancelAnimationFrame(frame);
      onLevel(0);
      void ctx.close().catch(() => undefined);
    },
  };
}

interface Live { id: number; brain?: CallBrain; line?: Line; mic?: MediaStream; audio?: HTMLAudioElement; meter?: ReturnType<typeof meter> }

export interface RealtimeScout {
  /** The call on screen, or null when there is none. */
  view: CallView | null;
  start: (o: CallStart) => void;
  /** Ends the call (End voice, Escape, a hidden tab). */
  stop: () => void;
  /** Gives Scout news to say now, such as a research that finished after its tool returned. */
  tell: (text: string, land?: () => void) => void;
}

export function useRealtimeScout(h: Omit<CallHandlers, "onView"> & { onLevel?: (v: number) => void }): RealtimeScout {
  const [view, setView] = useState<CallView | null>(null);
  const handlers = useRef(h);
  handlers.current = h;
  const live = useRef<Live | null>(null);
  const count = useRef(0);

  const hangUp = useCallback((id?: number) => {
    const c = live.current;
    if (!c || (id !== undefined && c.id !== id)) return;
    live.current = null;
    c.line?.close();
    c.mic?.getTracks().forEach((t) => t.stop());
    if (c.audio) {
      c.audio.pause();
      c.audio.srcObject = null;
    }
    c.meter?.stop();
    setView(null);
  }, []);

  const finish = useCallback((id: number, reason: EndReason, error?: string) => {
    if (live.current?.id !== id) return;
    hangUp(id);
    handlers.current.onEnd(reason, error);
  }, [hangUp]);

  const start = useCallback((o: CallStart) => {
    if (live.current) return;
    const id = ++count.current;
    const call: Live = { id };
    live.current = call;
    setView({ phase: "connecting", heard: "", said: "" });
    const current = () => live.current?.id === id;
    void (async () => {
      try {
        call.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        const missing = (e as Error).name === "NotFoundError";
        if (o.auto && !missing) return finish(id, "blocked");
        return finish(id, "no-mic", voiceErrorMessage(missing ? "audio-capture" : "not-allowed") ?? undefined);
      }
      if (!current()) return void call.mic.getTracks().forEach((t) => t.stop());
      try {
        const secret = o.guide
          ? await aiApi.guide({ lang: o.lang, ...o.guide })
          : await aiApi.realtime({ lang: o.lang, ...(o.research ? { research: o.research } : {}) });
        if (!current()) return void call.mic.getTracks().forEach((t) => t.stop());
        call.meter = meter((v) => handlers.current.onLevel?.(v));
        call.meter.add(call.mic);
        call.audio = new Audio();
        call.audio.autoplay = true;
        const brain = new CallBrain((event) => call.line?.send(event), {
          onView: (v) => { if (current()) setView(v); },
          onTool: (name, args, asked) => handlers.current.onTool(name, args, asked),
          onHeard: (text) => handlers.current.onHeard?.(text),
          onEnd: (reason, error) => finish(id, reason, error),
        });
        call.brain = brain;
        call.line = await dial(secret.clientSecret, call.mic, call.audio, {
          open: () => {
            brain.opened();
            if (o.opening) brain.tell(o.opening());
          },
          event: (e) => void brain.handle(e),
          closed: () => brain.end("error", brain.over ? undefined : "The call dropped. Tap Scout to start again."),
          remote: (s) => call.meter?.add(s),
          refused: () => {
            if (o.auto) finish(id, "blocked");
            return !!o.auto;
          },
        });
        if (!current()) call.line.close();
      } catch (e) {
        const message = e instanceof ScoutApiError || e instanceof Error ? e.message : "Scout's live voice couldn't start.";
        finish(id, "error", message);
      }
    })();
  }, [finish]);

  const stop = useCallback(() => {
    const c = live.current;
    if (!c) return;
    if (c.brain) c.brain.end("owner");
    else finish(c.id, "owner");
  }, [finish]);

  const tell = useCallback((text: string, land?: () => void) => live.current?.brain?.tell(text, land), []);

  useEffect(() => () => hangUp(), [hangUp]);
  return { view, start, stop, tell };
}
