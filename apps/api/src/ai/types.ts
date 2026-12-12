import type { IntentModel } from "@scout/compiler";
import type { StructuredModel } from "./structured.js";

export type AiLang = "hi-IN" | "en-IN";
/** Where a capability is served from. `direct` = our own key, `gateway` = Scout cloud, `off` = browser/rules fallback. */
export type Tier = "direct" | "gateway" | "off";

export interface Transcript {
  text: string;
  language?: string;
  provider: string;
}
export interface Speech {
  audio: Uint8Array;
  mime: string;
  provider: string;
}

/** What an AI backend can do. Every method is optional: a backend offers only what it has. */
/**
 * Selectable TTS voices across Sarvam Bulbul v4 Flash (low-latency conversational & Hinglish personas)
 * and Bulbul v3 (expressive adult voices). `scout` and `narrator` stay stable for existing callers.
 */
export const AI_VOICE_IDS = [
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
export type AiVoice = (typeof AI_VOICE_IDS)[number];

export interface AiProviders {
  readonly name: string;
  /** `script: "roman"` asks for Latin letters (a shop name for a Maps search), not Devanagari. */
  transcribe?(audio: Uint8Array, mime: string, lang: AiLang | "auto", script?: "roman"): Promise<Transcript>;
  speak?(text: string, lang: AiLang, voice?: AiVoice): Promise<Speech>;
  understand?: IntentModel;
  /** Named JSON tasks (business profile, ...). Not a general prompt proxy. */
  structured?: StructuredModel;
}

export interface Capabilities {
  transcribe: Tier;
  speak: Tier;
  understand: Tier;
  /** Human label for the UI badge, e.g. "Sarvam", "Scout cloud (Sarvam)", "offline". */
  label: string;
}

export const MAX_AUDIO_BYTES = 1_500_000; // about 60 s of compressed speech
export const MAX_SPEAK_CHARS = 400;
