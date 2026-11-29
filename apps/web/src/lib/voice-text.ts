/** Pure voice helpers (no DOM), so they can be unit-tested. Browser glue lives in voice.ts. */
import type { InvestigationView } from "@scout/contracts";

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

type View = Pick<InvestigationView, "revision" | "evidence" | "run" | "investigation">;

const KIND_EN: Record<string, [string, string]> = {
  comparable_ads: ["comparable ad", "comparable ads"],
  consumer_discussions: ["customer post", "customer posts"],
  price_check: ["price listing", "price listings"],
};
const KIND_HI: Record<string, string> = {
  comparable_ads: "मिलते-जुलते विज्ञापन",
  consumer_discussions: "ग्राहकों की पोस्ट",
  price_check: "कीमत वाली लिस्टिंग",
};

/**
 * What Scout says out loud when a run finishes. Short on purpose: counts, what was
 * reused, and, when the data is recorded, an honest label.
 */
export function spokenSummary(view: View, lang: VoiceLang, opts: { replay: boolean }): string {
  const live = view.evidence.filter((e) => e.applicability !== "excluded");
  const counts = new Map<string, number>();
  for (const e of live) counts.set(e.taskKind, (counts.get(e.taskKind) ?? 0) + 1);
  const kinds = ["comparable_ads", "consumer_discussions", "price_check"].filter((k) => (counts.get(k) ?? 0) > 0);
  const stats = view.run?.stats;
  const rev = view.revision.number;
  const partial = view.run?.status === "partial" || view.run?.status === "failed";

  if (lang === "hi-IN") {
    const parts = kinds.map((k) => `${counts.get(k)} ${KIND_HI[k]}`);
    const found = parts.length ? `${parts.join(", ")} मिले।` : "इस बार कुछ नहीं मिला।";
    const reuse = rev > 1 && stats ? (stats.externalCalls === 0 ? "कोई नई खोज नहीं करनी पड़ी, पहले का काम वही रखा।" : `${stats.externalCalls} नई खोज हुई, बाकी पहले से मौजूद था।`) : "";
    const label = opts.replay ? "ये रिकॉर्ड किया हुआ सैंपल डेटा है, लाइव खोज नहीं।" : "";
    const miss = partial ? "कुछ हिस्से पूरे नहीं हो सके।" : "";
    return [`संशोधन ${rev} तैयार।`, found, reuse, miss, label].filter(Boolean).join(" ");
  }

  const parts = kinds.map((k) => {
    const n = counts.get(k) ?? 0;
    const [one, many] = KIND_EN[k] ?? [k, k];
    return `${n} ${n === 1 ? one : many}`;
  });
  const found = parts.length ? `Found ${parts.join(", ")}.` : "Nothing came back this time.";
  const reuse = rev > 1 && stats ? (stats.externalCalls === 0 ? "No new searches needed; I kept your earlier work." : `${stats.externalCalls} new ${stats.externalCalls === 1 ? "search" : "searches"}, the rest was reused.`) : "";
  const label = opts.replay ? "This is recorded sample data, not a live search." : "";
  const miss = partial ? "Some parts could not finish." : "";
  return [`Revision ${rev} is ready.`, found, reuse, miss, label].filter(Boolean).join(" ");
}

/** Short spoken acknowledgements for operations that don't produce new research. */
export function spokenAck(kind: "export" | "restore", lang: VoiceLang): string {
  if (lang === "hi-IN") return kind === "export" ? "ब्रीफ तैयार है। स्क्रीन के दाईं ओर देखिए।" : "पुराना संशोधन वापस आ गया। कोई नई खोज नहीं करनी पड़ी।";
  return kind === "export" ? "The brief is ready. It's open on the right." : "Brought that version back. No new searches were needed.";
}
