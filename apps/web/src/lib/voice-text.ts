/** Pure voice helpers (no DOM), so they can be unit-tested. Browser glue lives in voice.ts. */
export { spokenAck, spokenFinding, spokenInsight, spokenSummary } from "@scout/exports";

export type VoiceLang = "hi-IN" | "en-IN";

export const VOICE_LANGS: Array<{ code: VoiceLang; label: string; hint: string }> = [
  { code: "hi-IN", label: "हिन्दी", hint: "Hindi or Hinglish" },
  { code: "en-IN", label: "English", hint: "Indian English" },
];

export const isVoiceLang = (v: unknown): v is VoiceLang => v === "hi-IN" || v === "en-IN";

const VOICE_MODEL_IDS = [
  "kavya_hi",
  "scout",
  "ishita_expressive",
  "simran_companion",
  "simran_enhi",
  "ritu_kids",
  "chhavi_kids",
  "nupur_en_kids",
  "shubh_enhi",
  "v3_simran",
  "narrator",
] as const;
export type VoiceModelId = (typeof VOICE_MODEL_IDS)[number];

export const DEFAULT_VOICE_MODEL: VoiceModelId = "kavya_hi";

export const VOICE_MODELS: Array<{ id: VoiceModelId; label: string; hint: string }> = [
  {
    id: "kavya_hi",
    label: "Kavya · Birdish Scout (Final · v4 Flash)",
    hint: "Final Scout voice: warm Kavya with a bright, nimble birdish lift tuned for Hindi & English",
  },
  {
    id: "ishita_expressive",
    label: "Ishita · Expressive Agent (v4 Flash)",
    hint: "Brisk, expressive Hinglish conversational voice-agent style",
  },
  {
    id: "simran_companion",
    label: "Simran · Companion (v4 Flash)",
    hint: "Natural, warm everyday Indian conversational companion",
  },
  {
    id: "simran_enhi",
    label: "Simran · Hinglish (v4 Flash)",
    hint: "Sub-250ms code-mixed Hinglish voice used on Scout calls",
  },
  {
    id: "ritu_kids",
    label: "Ritu · Young Mascot (v4 Flash)",
    hint: "Young-girl Hindi mascot voice",
  },
  {
    id: "chhavi_kids",
    label: "Chhavi · Young (v4 Flash)",
    hint: "Alternative young Hindi voice",
  },
  {
    id: "nupur_en_kids",
    label: "Nupur · English (v4 Flash)",
    hint: "Young Indian-English voice",
  },
  {
    id: "shubh_enhi",
    label: "Shubh · Hinglish (v4 Flash)",
    hint: "Crisp Hinglish male voice for offers and prices",
  },
  {
    id: "v3_simran",
    label: "Simran · Expressive (v3)",
    hint: "Expressive Bulbul v3 adult female voice",
  },
  {
    id: "narrator",
    label: "Shubh · Narrator (v3)",
    hint: "Adult Bulbul v3 voice used for reel voice-overs",
  },
];

export const isVoiceModelId = (v: unknown): v is VoiceModelId =>
  typeof v === "string" && (VOICE_MODEL_IDS as readonly string[]).includes(v);

export function voiceSampleText(lang: VoiceLang): string {
  return lang === "hi-IN"
    ? "नमस्ते! मैं Scout हूँ। इस हफ़्ते आपकी दुकान के ₹500 से कम वाले किस offer को promote करें?"
    : "Hi! I am Scout. Let us pick what to promote for your shop under ₹500 this week!";
}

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
