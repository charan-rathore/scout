/** Pure voice helpers (no DOM), so they can be unit-tested. Browser glue lives in voice.ts. */
export { spokenAck, spokenFinding, spokenInsight, spokenNextStep, spokenSummary } from "@scout/exports";

export type VoiceLang = "hi-IN" | "en-IN";

export const VOICE_LANGS: Array<{ code: VoiceLang; label: string; hint: string }> = [
  { code: "hi-IN", label: "हिन्दी", hint: "Hindi or Hinglish" },
  { code: "en-IN", label: "English", hint: "Indian English" },
];

export const isVoiceLang = (v: unknown): v is VoiceLang => v === "hi-IN" || v === "en-IN";

/**
 * A friendly, actionable message for a SpeechRecognition error code, or null when the
 * "error" is just us stopping the microphone.
 */
export function voiceErrorMessage(code: string): string | null {
  switch (code) {
    case "aborted":
      return null;
    case "not-allowed":
    case "service-not-allowed":
      return "The microphone is blocked. Allow it in the address bar (the lock icon), then tap the mic again. You can still type.";
    case "audio-capture":
      return "No microphone was found. Plug one in or check your system sound settings. You can still type.";
    case "no-speech":
      return "I didn't hear anything. Tap the mic and try again, a little closer to the microphone.";
    case "network":
      return "The browser's speech service couldn't be reached. Check your internet and try again, or type instead.";
    case "language-not-supported":
      return "This browser can't recognise that language. Switch the language or type instead.";
    default:
      return `Voice input stopped (${code}). Try again, or type instead.`;
  }
}

type Voice = { lang: string; name: string; localService?: boolean };

/** Pick the best installed voice for a language: exact locale, then same language, preferring Google/Microsoft quality voices. */
export function pickVoiceIndex(voices: Voice[], lang: VoiceLang): number {
  const prefix = lang.slice(0, 2).toLowerCase();
  const score = (v: Voice) => {
    const l = v.lang.replace("_", "-").toLowerCase();
    let s = 0;
    if (l === lang.toLowerCase()) s += 4;
    else if (l.startsWith(prefix)) s += 2;
    else return -1;
    if (/google|microsoft|natural|neural/i.test(v.name)) s += 1;
    return s;
  };
  let best = -1;
  let bestScore = -1;
  voices.forEach((v, i) => {
    const sc = score(v);
    if (sc > bestScore) {
      best = i;
      bestScore = sc;
    }
  });
  return best;
}
