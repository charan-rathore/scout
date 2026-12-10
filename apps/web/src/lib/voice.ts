/**
 * Browser voice: speech in (Web Speech API SpeechRecognition) and speech out
 * (speechSynthesis). No keys, no server. Works in Chrome and Edge; where it is
 * missing the UI says so and typing (or Wispr Flow dictation) still works.
 *
 * Privacy: Chrome streams microphone audio to Google's speech service for
 * recognition. Scout stores no audio, only the transcript the user sends.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { aiApi, ScoutApiError } from "./api";
import { pickVoiceIndex, voiceErrorMessage, type VoiceLang } from "./voice-text";
import { createSessionGuard, isQuietError, type TurnOutcome } from "./voice-session";

interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<RecognitionResultLike>;
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onresult: ((e: RecognitionEventLike) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

const ctor = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const recognitionSupported = () => ctor() !== null;
export const synthesisSupported = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

let speechGeneration = 0;
let releaseAudio: (() => void) | undefined;
let playing = false;
const idleWaiters = new Set<() => void>();
let idleTimer: ReturnType<typeof setTimeout> | undefined;
const IDLE_SETTLE_MS = 300; // a beat after our voice stops, so the mic does not catch its tail
// Chrome's speechSynthesis sometimes never fires onend. Without a deadline the idle gate would stay closed for good and a
// "keep talking" conversation would stall silently, so every reply gets one, sized to its length and capped.
let watchdog: ReturnType<typeof setTimeout> | undefined;
export const speechDeadlineMs = (text: string) => Math.min(30_000, 8_000 + text.length * 90);
function armWatchdog(generation: number, text: string) {
  if (watchdog) clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    watchdog = undefined;
    speechEnded(generation);
  }, speechDeadlineMs(text));
}

function speechEnded(generation: number) {
  if (generation !== speechGeneration) return;
  if (watchdog) { clearTimeout(watchdog); watchdog = undefined; }
  playing = false;
  scheduleIdle();
}
function scheduleIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = undefined;
    if (playing) return;
    const waiters = [...idleWaiters];
    idleWaiters.clear();
    for (const w of waiters) w();
  }, IDLE_SETTLE_MS);
}
/** Run `cb` once, after our own voice has been quiet for a moment. Returns a cancel function. */
export function whenSpeechIdle(cb: () => void): () => void {
  idleWaiters.add(cb);
  if (!playing) scheduleIdle();
  return () => void idleWaiters.delete(cb);
}
export const isSpeaking = () => playing;

export function stopSpeaking() {
  // Invalidate pending cloud requests before stopping audio. A late resolve or
  // rejection must not start playback (including the device fallback).
  speechGeneration++;
  playing = false;
  if (watchdog) { clearTimeout(watchdog); watchdog = undefined; }
  releaseAudio?.();
  if (synthesisSupported()) window.speechSynthesis.cancel();
  if (idleWaiters.size) scheduleIdle();
}

/**
 * Speak a reply. Only the newest, non-cancelled reply owns playback.
 * If cloud playback fails for the current reply, fall back to the device voice.
 */
export async function speakSmart(text: string, lang: VoiceLang, server: boolean, onEnd?: (playedToEnd: boolean) => void) {
  stopSpeaking();
  const generation = speechGeneration;
  playing = true;
  armWatchdog(generation, text);
  if (server) {
    let url: string | undefined;
    let release: (() => void) | undefined;
    let completed = false;
    try {
      const blob = await aiApi.speak(text, lang);
      if (generation !== speechGeneration) return;
      url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const objectUrl = url;
      let released = false;
      release = () => {
        if (released) return;
        released = true;
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        URL.revokeObjectURL(objectUrl);
        if (releaseAudio === release) releaseAudio = undefined;
      };
      releaseAudio = release;
      const done = (playedToEnd: boolean) => {
        if (released) return;
        completed = true;
        release?.();
        if (generation === speechGeneration) {
          speechEnded(generation);
          onEnd?.(playedToEnd);
        }
      };
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      await audio.play();
      if (generation === speechGeneration && !completed) armWatchdog(generation, text);
      return;
    } catch {
      if (release) release();
      else if (url) URL.revokeObjectURL(url);
      if (generation !== speechGeneration || completed) return;
    }
  }
  speakDevice(text, lang, generation, onEnd);
}

export function speak(text: string, lang: VoiceLang, onEnd?: () => void) {
  stopSpeaking();
  playing = true;
  armWatchdog(speechGeneration, text);
  speakDevice(text, lang, speechGeneration, onEnd);
}

function speakDevice(text: string, lang: VoiceLang, generation: number, onEnd?: (playedToEnd: boolean) => void) {
  if (generation !== speechGeneration) return;
  if (!synthesisSupported() || !text.trim()) {
    speechEnded(generation);
    return onEnd?.(false);
  }
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.96;
  const voices = synth.getVoices();
  const i = pickVoiceIndex(voices, lang);
  if (i >= 0) u.voice = voices[i] ?? null;
  let completed = false;
  const done = (playedToEnd: boolean) => {
    if (completed || generation !== speechGeneration) return;
    completed = true;
    speechEnded(generation);
    onEnd?.(playedToEnd);
  };
  u.onend = () => done(true);
  u.onerror = () => done(false);
  synth.speak(u);
}

export interface VoiceInput {
  supported: boolean;
  listening: boolean;
  /** Asked for the mic but not recording yet (the browser permission prompt). `stop()` cancels it. */
  pending: boolean;
  error: string | null;
  /** `hold`: the owner is holding Space; listen through every pause until `stop()`, never cut a sentence short. */
  start: (o?: { hold?: boolean }) => boolean;
  stop: () => void;
  cancel: () => void;
}

/** How long a pause may last before a tap-started turn ends. Long enough for "umm…" mid-sentence in Hinglish. */
export const PATIENCE_MS = 2200;

/** Push-to-talk style: one utterance per start. `onFinal` fires once with the full transcript. */
export function useVoiceInput(opts: { lang: VoiceLang; onInterim: (text: string) => void; onFinal: (text: string, isFinal: boolean) => void; onTurnEnd?: (o: TurnOutcome) => void }): VoiceInput {
  const [listening, setListening] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<RecognitionLike | null>(null);
  const handlers = useRef(opts);
  handlers.current = opts;

  // After unmount nothing may fire: the old session is dropped before it can call back into a dead component.
  useEffect(() => () => {
    const old = recRef.current;
    recRef.current = null;
    old?.abort();
  }, []);

  const start = useCallback((o?: { hold?: boolean }) => {
    const Ctor = ctor();
    if (!Ctor) return false;
    if (recRef.current) return false; // one session at a time: a second tap or a reopen must not stack mics
    stopSpeaking(); // never transcribe our own voice
    const rec = new Ctor();
    recRef.current = rec;
    rec.lang = handlers.current.lang;
    // Continuous, so a pause doesn't end the turn: Scout decides when the owner has finished, not the engine.
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = "";
    let interimText = "";
    let failed = false;
    let patience: ReturnType<typeof setTimeout> | undefined;
    // A tapped turn ends after PATIENCE_MS of quiet once something was said; a held turn ends only on release.
    const waitForMore = () => {
      clearTimeout(patience);
      if (!o?.hold) patience = setTimeout(() => rec.stop(), PATIENCE_MS);
    };

    rec.onstart = () => {
      if (recRef.current !== rec) return;
      setError(null);
      setPending(false);
      setListening(true);
    };
    rec.onresult = (e) => {
      if (recRef.current !== rec) return;
      let fin = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) fin += r[0].transcript;
        else interim += r[0].transcript;
      }
      finalText = fin.trim();
      interimText = (fin + interim).trim();
      handlers.current.onInterim(interimText);
      waitForMore();
    };
    rec.onerror = (e) => {
      if (recRef.current !== rec) return;
      failed = !isQuietError(e.error); // Chrome reports plain silence as "no-speech": a quiet turn, not a failure
      const msg = voiceErrorMessage(e.error);
      if (msg) setError(msg);
    };
    rec.onend = () => {
      clearTimeout(patience);
      if (recRef.current !== rec) return; // superseded or unmounted: stay silent
      recRef.current = null;
      setPending(false);
      setListening(false);
      // Some engines end without a final result; a clear interim transcript is still what the user said.
      const said = (finalText || interimText).trim();
      if (said && !failed) {
        handlers.current.onFinal(said, !!finalText && finalText === said);
        handlers.current.onTurnEnd?.("said");
      } else handlers.current.onTurnEnd?.(failed ? "error" : "quiet");
    };
    try {
      setPending(true);
      rec.start();
      return true;
    } catch {
      recRef.current = null;
      setPending(false);
      setError("The microphone is already in use. Wait a moment and tap the mic again.");
      handlers.current.onTurnEnd?.("error");
      return false;
    }
  }, []);

  const stop = useCallback(() => recRef.current?.stop(), []);

  const cancel = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    rec?.abort();
    setPending(false);
    setListening(false);
  }, []);

  return { supported: recognitionSupported(), listening, pending, error, start, stop, cancel };
}

/* ---------------------------------------------------------------- recorded speech (server STT) */

export const recorderSupported = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";

const SPEECH_RMS = 0.025; // loudness that counts as speech
const SILENCE_MS = 1800; // stop this long after the last speech (a held turn ignores it)
const NO_SPEECH_MS = 7000;
const MAX_MS = 15000;
const HOLD_MAX_MS = 90000; // a held turn: the owner decides when it ends

export interface RecorderInput extends VoiceInput {
  transcribing: boolean;
}

/**
 * Push-to-talk with server speech recognition: record, stop on silence, send the clip to /v1/ai/transcribe.
 * `onUnavailable` fires when the server cannot transcribe (no key, gateway down, over budget) so the caller can
 * switch to the browser recogniser. `onLevel` (0..1) is called every frame without re-rendering.
 */
export function useRecorderInput(opts: { lang: VoiceLang; onFinal: (text: string) => void; onUnavailable: (why: string) => void; onLevel?: (v: number) => void; onTurnEnd?: (o: TurnOutcome) => void }): RecorderInput {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const transcription = useRef<AbortController | null>(null);
  const handlers = useRef(opts);
  handlers.current = opts;
  // Session lifecycle: `busy` covers asking for the mic through to the end of transcription, so a second start cannot stack a
  // second stream. `epoch` changes on unmount or cancel; a session from an older epoch releases the mic and says nothing.
  const guard = useRef(createSessionGuard());
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    const g = guard.current;
    return () => {
      cancelled.current = true;
      g.cancel();
      stopRef.current?.();
      transcription.current?.abort();
    };
  }, []);

  const start = useCallback(async (o?: { hold?: boolean }) => {
    if (!recorderSupported()) return;
    const hold = !!o?.hold;
    const g = guard.current;
    const mine = g.begin();
    if (mine === null) return;
    const stale = () => cancelled.current || g.isStale(mine);
    const turnEnd = (o: TurnOutcome) => { if (!stale()) handlers.current.onTurnEnd?.(o); };
    stopSpeaking(); // never record our own voice
    setError(null);
    setPending(true);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      guard.current.end();
      if (stale()) return;
      setPending(false);
      const name = (e as DOMException).name;
      setError(voiceErrorMessage(name === "NotFoundError" ? "audio-capture" : "not-allowed"));
      turnEnd("error");
      return;
    }
    if (stale()) {
      setPending(false);
      // The component went away (or the owner cancelled) while the browser was asking. Never leave the mic light on.
      stream.getTracks().forEach((tr) => tr.stop());
      guard.current.end();
      return;
    }
    // Everything between getting the stream and starting the recorder can throw (unsupported mime, AudioContext limit).
    // The stream must then be released and the session guard freed, or the mic light stays on and every later tap is ignored.
    let rec: MediaRecorder;
    let ac: AudioContext | undefined;
    let analyser: AnalyserNode;
    const chunks: Blob[] = [];
    try {
      const mime = pickMime();
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      ac = new AudioContext();
      analyser = ac.createAnalyser();
      analyser.fftSize = 1024;
      ac.createMediaStreamSource(stream).connect(analyser);
    } catch {
      stream.getTracks().forEach((tr) => tr.stop());
      void ac?.close().catch(() => {});
      guard.current.end();
      setPending(false);
      if (!stale()) {
        setError(voiceErrorMessage("audio-capture"));
        turnEnd("error");
      }
      return;
    }
    const audioCtx = ac;
    const buf = new Uint8Array(analyser.fftSize);
    const t0 = performance.now();
    let heard = false;
    let lastVoice = t0;
    let raf = 0;
    let stopped = false;

    const finish = () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      handlers.current.onLevel?.(0);
      if (rec.state !== "inactive") rec.stop();
    };
    stopRef.current = finish;

    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += ((v - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / buf.length);
      handlers.current.onLevel?.(Math.min(1, rms * 6));
      const t = performance.now();
      if (rms > SPEECH_RMS) {
        heard = true;
        lastVoice = t;
      }
      if (hold ? t - t0 > HOLD_MAX_MS
        : (heard && t - lastVoice > SILENCE_MS) || (!heard && t - t0 > NO_SPEECH_MS) || t - t0 > MAX_MS) return finish();
      raf = requestAnimationFrame(tick);
    };

    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      void audioCtx.close();
      stopRef.current = null;
      if (stale()) { guard.current.end(); return; }
      setListening(false);
      if (!heard) {
        guard.current.end();
        setError(voiceErrorMessage("no-speech"));
        return turnEnd("quiet");
      }
      setTranscribing(true);
      const controller = new AbortController();
      transcription.current = controller;
      let outcome: TurnOutcome = "error";
      try {
        const r = await aiApi.transcribe(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), handlers.current.lang, controller.signal);
        if (stale()) return;
        if (!r.text) { setError("I couldn't make that out. Tap the mic and try again."); outcome = "quiet"; }
        else { handlers.current.onFinal(r.text); outcome = "said"; }
      } catch (e) {
        if (stale()) return;
        const err = e as ScoutApiError;
        // no key, gateway down, or budget used up: the caller switches to browser speech
        if (err.status === 503 || err.status === 429 || err.status === 0) handlers.current.onUnavailable(err.message);
        else setError(err.message);
      } finally {
        transcription.current = null;
        guard.current.end();
        if (!stale()) setTranscribing(false);
      }
      turnEnd(outcome);
    };
    try {
      rec.start();
    } catch {
      stream.getTracks().forEach((tr) => tr.stop());
      void audioCtx.close();
      guard.current.end();
      setPending(false);
      setError(voiceErrorMessage("audio-capture"));
      turnEnd("error");
      return;
    }
    setPending(false);
    setListening(true);
    raf = requestAnimationFrame(tick);
  }, []);

  // While the browser is still asking for the mic there is no recording to stop: cancel the pending session instead.
  const stop = useCallback(() => {
    if (stopRef.current) stopRef.current();
    else if (guard.current.busy) {
      guard.current.cancel();
      setPending(false);
    }
  }, []);
  const cancel = useCallback(() => {
    guard.current.cancel();
    stopRef.current?.();
    transcription.current?.abort();
    setPending(false);
    setListening(false);
    setTranscribing(false);
  }, []);
  const tryStart = (o?: { hold?: boolean }) => {
    if (!recorderSupported() || guard.current.busy) return false;
    void start(o);
    return true;
  };
  return { supported: recorderSupported(), listening, pending, transcribing, error, start: tryStart, stop, cancel };
}
