/**
 * Browser voice: speech in (Web Speech API SpeechRecognition) and speech out
 * (speechSynthesis). No keys, no server. Works in Chrome and Edge; where it is
 * missing the UI says so and typing (or Wispr Flow dictation) still works.
 *
 * Privacy: Chrome streams microphone audio to Google's speech service for
 * recognition. Scout stores no audio, only the transcript the user sends.
 */
import { useCallback, useEffect, useRef, useState } from "react";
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

export function stopSpeaking() {
  if (synthesisSupported()) window.speechSynthesis.cancel();
}

export function speak(text: string, lang: VoiceLang, onEnd?: () => void) {
  if (!synthesisSupported() || !text.trim()) return onEnd?.();
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  u.rate = 0.96;
  const voices = synth.getVoices();
  const i = pickVoiceIndex(voices, lang);
  if (i >= 0) u.voice = voices[i] ?? null;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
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
export function useVoiceInput(opts: { lang: VoiceLang; onInterim: (text: string) => void; onFinal: (text: string) => void }): VoiceInput {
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
      if (said && !failed) handlers.current.onFinal(said);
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
