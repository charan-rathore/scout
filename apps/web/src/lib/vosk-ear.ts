/**
 * The third ear: Vosk, an open-source recogniser compiled to WebAssembly, running entirely in the owner's browser.
 * No key, no server, live words as the owner speaks. Scout uses it only when neither the browser's recogniser (Chrome,
 * Edge, Safari) nor Scout's own speech service (Sarvam) can listen: Brave or Firefox on a copy of Scout without its keys.
 *
 * The model is downloaded once per visit (about 37 MB for Indian English) and cached by the browser. A Hindi model can be
 * pointed at with VITE_VOSK_MODEL_HI (a .tar.gz of alphacephei's vosk-model-small-hi); until then Hindi turns use the
 * Indian English model, which still catches shop names, places and English words in Hinglish.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceLang } from "./voice-text";
import type { TurnOutcome } from "./voice-session";

type VoskModel = Awaited<ReturnType<typeof import("vosk-browser")["createModel"]>>;

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
export const VOSK_MODELS: Record<VoiceLang, string | undefined> = {
  "en-IN": env.VITE_VOSK_MODEL_EN || "https://ccoreilly.github.io/vosk-browser/models/vosk-model-small-en-in-0.4.tar.gz",
  "hi-IN": env.VITE_VOSK_MODEL_HI || undefined,
};
export const voskModelFor = (lang: VoiceLang) => VOSK_MODELS[lang] ?? VOSK_MODELS["en-IN"]!;

/** Worth a 37 MB download? Not on a data-saver connection or 2G, and not without WebAssembly or a microphone. */
export function voskPossible(): boolean {
  if (typeof window === "undefined" || typeof WebAssembly === "undefined" || typeof AudioContext === "undefined") return false;
  if (!navigator.mediaDevices?.getUserMedia) return false;
  const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return !(c?.saveData || c?.effectiveType === "2g" || c?.effectiveType === "slow-2g");
}

const models = new Map<string, Promise<VoskModel>>();
function loadModel(url: string): Promise<VoskModel> {
  let m = models.get(url);
  if (!m) {
    m = import("vosk-browser").then((v) => v.createModel(url, -1));
    m.catch(() => models.delete(url)); // a failed download may be retried on the next tap
    models.set(url, m);
  }
  return m;
}

const QUIET_AFTER_WORDS_MS = 1600; // a pause this long after words ends a tapped turn
const NO_SPEECH_MS = 8000;
const MAX_MS = 20000;

export interface VoskInput {
  supported: boolean;
  listening: boolean;
  pending: boolean;
  /** Downloading the model the first time. */
  loading: boolean;
  error: string | null;
  start: (o?: { hold?: boolean }) => boolean;
  stop: () => void;
  cancel: () => void;
}

export function useVoskInput(opts: { lang: VoiceLang; onInterim: (t: string) => void; onFinal: (t: string, isFinal: boolean) => void; onTurnEnd?: (o: TurnOutcome) => void }): VoskInput {
  const [listening, setListening] = useState(false);
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handlers = useRef(opts);
  handlers.current = opts;
  const session = useRef<{ finish: (send: boolean) => void } | null>(null);

  useEffect(() => () => session.current?.finish(false), []);

  const start = useCallback((o?: { hold?: boolean }) => {
    if (session.current || !voskPossible()) return false;
    let alive = true;
    let finishFn: (send: boolean) => void = () => { alive = false; };
    session.current = { finish: (send) => finishFn(send) };
    setError(null);
    setPending(true);
    void (async () => {
      let model: VoskModel;
      try {
        setLoading(!models.has(voskModelFor(handlers.current.lang)));
        model = await loadModel(voskModelFor(handlers.current.lang));
      } catch {
        session.current = null;
        setPending(false);
        setLoading(false);
        setError("Scout couldn't download its offline ears. Check the connection, or type instead.");
        handlers.current.onTurnEnd?.("error");
        return;
      }
      setLoading(false);
      if (!alive) { setPending(false); return; }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      } catch {
        session.current = null;
        setPending(false);
        setError("The microphone is blocked. Allow it in the address bar, then tap Scout again.");
        handlers.current.onTurnEnd?.("error");
        return;
      }
      if (!alive) { stream.getTracks().forEach((t) => t.stop()); setPending(false); return; }
      const ac = new AudioContext();
      const rec = new model.KaldiRecognizer(ac.sampleRate);
      const done: string[] = [];
      let partial = "";
      const t0 = performance.now();
      let lastWords = 0;
      const said = () => [...done, partial].filter(Boolean).join(" ").trim();
      rec.on("result", (m) => {
        const text = "result" in m && "text" in m.result ? m.result.text.trim() : "";
        if (text) { done.push(text); partial = ""; lastWords = performance.now(); handlers.current.onInterim(said()); }
      });
      rec.on("partialresult", (m) => {
        const p = "result" in m && "partial" in m.result ? m.result.partial.trim() : "";
        if (p && p !== partial) { partial = p; lastWords = performance.now(); handlers.current.onInterim(said()); }
      });
      const src = ac.createMediaStreamSource(stream);
      // ScriptProcessor is deprecated but works in every browser vosk-browser supports, and it is what the library takes.
      const node = ac.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (e) => { try { rec.acceptWaveform(e.inputBuffer); } catch { /* recogniser gone */ } };
      src.connect(node);
      node.connect(ac.destination);
      const timer = window.setInterval(() => {
        const t = performance.now();
        if (o?.hold) { if (t - t0 > 90_000) finishFn(true); return; }
        if (lastWords && t - lastWords > QUIET_AFTER_WORDS_MS) finishFn(true);
        else if (!lastWords && t - t0 > NO_SPEECH_MS) finishFn(true);
        else if (t - t0 > MAX_MS) finishFn(true);
      }, 200);
      finishFn = (send) => {
        if (!alive) return;
        alive = false;
        clearInterval(timer);
        node.disconnect();
        src.disconnect();
        stream.getTracks().forEach((tr) => tr.stop());
        void ac.close().catch(() => {});
        try { rec.remove(); } catch { /* removed */ }
        session.current = null;
        setListening(false);
        setPending(false);
        if (!send) return;
        const text = said();
        if (text) { handlers.current.onFinal(text, true); handlers.current.onTurnEnd?.("said"); }
        else {
          setError("I didn't hear anything. Tap Scout and try again, a little closer to the microphone.");
          handlers.current.onTurnEnd?.("quiet");
        }
      };
      setPending(false);
      setListening(true);
    })();
    return true;
  }, []);

  const stop = useCallback(() => session.current?.finish(true), []);
  const cancel = useCallback(() => { session.current?.finish(false); setPending(false); setListening(false); }, []);
  return { supported: voskPossible(), listening, pending, loading, error, start, stop, cancel };
}
