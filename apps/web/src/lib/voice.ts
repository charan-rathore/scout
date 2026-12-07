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

export function stopSpeaking() {
  // Invalidate pending cloud requests before stopping audio. A late resolve or
  // rejection must not start playback (including the device fallback).
  speechGeneration++;
  releaseAudio?.();
  if (synthesisSupported()) window.speechSynthesis.cancel();
}

/**
 * Speak a reply. Only the newest, non-cancelled reply owns playback.
 * If cloud playback fails for the current reply, fall back to the device voice.
 */
export async function speakSmart(text: string, lang: VoiceLang, server: boolean, onEnd?: () => void) {
  stopSpeaking();
  const generation = speechGeneration;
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
      const done = () => {
        if (released) return;
        completed = true;
        release?.();
        if (generation === speechGeneration) onEnd?.();
      };
      audio.onended = done;
      audio.onerror = done;
      await audio.play();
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
  speakDevice(text, lang, speechGeneration, onEnd);
}

function speakDevice(text: string, lang: VoiceLang, generation: number, onEnd?: () => void) {
  if (generation !== speechGeneration) return;
  if (!synthesisSupported() || !text.trim()) return onEnd?.();
  const synth = window.speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.96;
  const voices = synth.getVoices();
  const i = pickVoiceIndex(voices, lang);
  if (i >= 0) u.voice = voices[i] ?? null;
  let completed = false;
  const done = () => {
    if (completed || generation !== speechGeneration) return;
    completed = true;
    onEnd?.();
  };
  u.onend = done;
  u.onerror = done;
  synth.speak(u);
}

export interface VoiceInput {
  supported: boolean;
  listening: boolean;
  error: string | null;
  start: () => void;
  stop: () => void;
}

/** Push-to-talk style: one utterance per start. `onFinal` fires once with the full transcript. */
export function useVoiceInput(opts: { lang: VoiceLang; onInterim: (text: string) => void; onFinal: (text: string, isFinal: boolean) => void }): VoiceInput {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<RecognitionLike | null>(null);
  const handlers = useRef(opts);
  handlers.current = opts;

  useEffect(() => () => recRef.current?.abort(), []);

  const start = useCallback(() => {
    const Ctor = ctor();
    if (!Ctor) return;
    stopSpeaking(); // never transcribe our own voice
    recRef.current?.abort();
    const rec = new Ctor();
    recRef.current = rec;
    rec.lang = handlers.current.lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = "";
    let interimText = "";
    let failed = false;

    rec.onstart = () => {
      setError(null);
      setListening(true);
    };
    rec.onresult = (e) => {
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
    };
    rec.onerror = (e) => {
      failed = true;
      const msg = voiceErrorMessage(e.error);
      if (msg) setError(msg);
    };
    rec.onend = () => {
      setListening(false);
      if (recRef.current === rec) recRef.current = null;
      // Some engines end without a final result; a clear interim transcript is still what the user said.
      const said = (finalText || interimText).trim();
      if (said && !failed) handlers.current.onFinal(said, !!finalText && finalText === said);
    };
    try {
      rec.start();
    } catch {
      setError("The microphone is already in use. Wait a moment and tap the mic again.");
    }
  }, []);

  const stop = useCallback(() => recRef.current?.stop(), []);

  return { supported: recognitionSupported(), listening, error, start, stop };
}

/* ---------------------------------------------------------------- recorded speech (server STT) */

export const recorderSupported = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

const pickMime = () => ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";

const SPEECH_RMS = 0.025; // loudness that counts as speech
const SILENCE_MS = 1100; // stop this long after the last speech
const NO_SPEECH_MS = 7000;
const MAX_MS = 15000;

export interface RecorderInput extends VoiceInput {
  transcribing: boolean;
}

/**
 * Push-to-talk with server speech recognition: record, stop on silence, send the clip to /v1/ai/transcribe.
 * `onUnavailable` fires when the server cannot transcribe (no key, gateway down, over budget) so the caller can
 * switch to the browser recogniser. `onLevel` (0..1) is called every frame without re-rendering.
 */
export function useRecorderInput(opts: { lang: VoiceLang; onFinal: (text: string) => void; onUnavailable: (why: string) => void; onLevel?: (v: number) => void }): RecorderInput {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const handlers = useRef(opts);
  handlers.current = opts;

  useEffect(() => () => stopRef.current?.(), []);

  const start = useCallback(async () => {
    if (!recorderSupported()) return;
    stopSpeaking(); // never record our own voice
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      const name = (e as DOMException).name;
      setError(voiceErrorMessage(name === "NotFoundError" ? "audio-capture" : "not-allowed"));
      return;
    }
    const mime = pickMime();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

    const ac = new AudioContext();
    const analyser = ac.createAnalyser();
    analyser.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(analyser);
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
      if ((heard && t - lastVoice > SILENCE_MS) || (!heard && t - t0 > NO_SPEECH_MS) || t - t0 > MAX_MS) return finish();
      raf = requestAnimationFrame(tick);
    };

    rec.onstop = async () => {
      stream.getTracks().forEach((tr) => tr.stop());
      void ac.close();
      stopRef.current = null;
      setListening(false);
      if (!heard) return setError(voiceErrorMessage("no-speech"));
      setTranscribing(true);
      try {
        const r = await aiApi.transcribe(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), handlers.current.lang);
        if (!r.text) setError("I couldn't make that out. Tap the mic and try again.");
        else handlers.current.onFinal(r.text);
      } catch (e) {
        const err = e as ScoutApiError;
        // no key, gateway down, or budget used up: the caller switches to browser speech
        if (err.status === 503 || err.status === 429 || err.status === 0) handlers.current.onUnavailable(err.message);
        else setError(err.message);
      } finally {
        setTranscribing(false);
      }
    };
    rec.start();
    setListening(true);
    raf = requestAnimationFrame(tick);
  }, []);

  const stop = useCallback(() => stopRef.current?.(), []);
  return { supported: recorderSupported(), listening, transcribing, error, start: () => void start(), stop };
}
