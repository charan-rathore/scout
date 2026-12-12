import type { VoiceLang } from "./voice-text";

/**
 * Reading the owner's answer to "Shall I start the research?", and which language they are speaking.
 * Pure, so every way people really say yes (or no) is tested. A one-word whitelist failed in use: "Start the research."
 * was not on it, so Scout read it back as a new request and asked again, forever.
 */

const squash = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFC")
    .replace(/[^\p{L}\p{N}\p{M}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const YES_WORDS =
  /\b(yes|yeah|yea|yep|yup|ya|sure|ok|okay|okk|alright|right|correct|go|proceed|continue|start|begin|please|do it|haan|han|haa|ha|hanji|ji|theek|thik|bilkul|zaroor|zarur|jaroor|jarur|shuru|karo|kar do|kardo|kariye|kijiye|chalo|chaliye|sahi)\b|हाँ|हां|हा|जी|ठीक|बिलकुल|बिल्कुल|ज़रूर|जरूर|शुरू|करो|करिए|कीजिए|चलो|चलिए|सही/u;
const NO_WORDS =
  /\b(no|nope|nah|nahi|nahin|nai|mat|ruko|rukiye|rehne do|cancel|stop|dont|don't|wait|not now|later)\b|नहीं|नही|मत|रुको|रुकिए|रहने दो/u;

/**
 * The instructions at the end of Scout's own question. Nobody says them back, and they contain "yes", so a speaker leaking the
 * tail of Scout's voice into the next turn must not count as a go-ahead.
 */
const ECHO = [
  "say yes or tell me what to change",
  "say yes or no",
  "हाँ बोलिए या बताइए क्या बदलना है",
  "हाँ या नहीं बोलिए",
];
const withoutEcho = (t: string) =>
  ECHO.reduce((s, phrase) => s.split(phrase).join(" "), t)
    .replace(/\s+/g, " ")
    .trim();

export type ConfirmAnswer ="yes" | "no" | "unclear" | "new";

/**
 * What the owner's words mean while a request is waiting for a yes:
 *  - "yes": a short go-ahead in any of the ways people say it ("Start the research.", "haan shuru karo", "हाँ जी", "go ahead");
 *  - "no": a short no ("nahi", "ruko", "cancel");
 *  - "unclear": a few words that are neither ("hmm", "kya?"): ask again, keep the request waiting;
 *  - "new": anything longer is a fresh or corrected request.
 */
export function confirmAnswer(text: string): ConfirmAnswer {
  const t = withoutEcho(squash(text));
  if (!t) return "unclear";
  const words = t.split(" ").length;
  const yes = YES_WORDS.test(t);
  const no = NO_WORDS.test(t);
  // "Start the research" / "research shuru karo" is a go-ahead even when it runs a little long.
  const goResearch = /\b(research|search|reel)\b|रिसर्च/u.test(t) && yes && !no;
  if (no && !yes && words <= 6) return "no";
  if (yes && !no && (words <= 6 || (goResearch && words <= 10))) return "yes";
  if (words <= 3) return "unclear";
  return "new";
}

/** Short Hindi words people use in Roman script. Common English words that look the same ("main", "to", "the") are left out. */
const HINGLISH =
  /\b(hai|hain|ho|mein|mera|meri|mere|mujhe|maine|humne|hum|hamara|hamare|aap|aapka|apna|apne|kya|kyun|kaise|kaisa|karo|karna|karni|karoon|karein|kijiye|chahiye|chahta|chahti|nahi|nahin|haan|ji|ki|ka|ke|ko|se|aur|bhi|toh|tha|thi|wala|wali|wale|jaise|jab|bola|boli|dekha|dekhe|liye|accha|achha|theek|bilkul|shuru|chalo|batao|bataiye|dukaan|dukan|yeh|ye|woh|lekin|matlab|bas|abhi|sab|kuch|bahut|zyada|sasta)\b/gi;

/**
 * The language the owner just spoke, for Scout's reply: what the speech service detected, checked against the words.
 * Devanagari, or a few Hindi words in Roman script (Hinglish), is Hindi; a plain English sentence is English; anything too short
 * to tell keeps the current language.
 */
export function spokenLanguage(text: string, detected: string | undefined, current: VoiceLang): VoiceLang {
  if (/[ऀ-ॿ]/.test(text)) return "hi-IN";
  const hinglish = (text.match(HINGLISH) ?? []).length;
  const latinWords = (text.match(/[a-z]+/gi) ?? []).length;
  if (hinglish >= 2 || (hinglish >= 1 && latinWords <= 4)) return "hi-IN";
  const said = detected?.toLowerCase() ?? "";
  if (said.startsWith("hi")) return "hi-IN";
  if (latinWords >= 3) return "en-IN";
  if (said.startsWith("en")) return "en-IN";
  return current;
}

/** What Scout says. It never reads the owner's sentence back to them: their words are already on the screen. */
export const confirmLines = {
  ask: (lang: VoiceLang) =>
    lang === "en-IN" ? "Got it. Shall I start the research? Say yes, or tell me what to change." : "समझ गई। रिसर्च शुरू करूँ? हाँ बोलिए, या बताइए क्या बदलना है।",
  again: (lang: VoiceLang) => (lang === "en-IN" ? "Sorry, shall I start the research? Say yes or no." : "माफ़ कीजिए, रिसर्च शुरू करूँ? हाँ या नहीं बोलिए।"),
  dropped: (lang: VoiceLang) => (lang === "en-IN" ? "Okay. Tell me again whenever you're ready." : "ठीक है। जब चाहें दोबारा बोलिए।"),
  nothingWaiting: (lang: VoiceLang) =>
    lang === "en-IN" ? "No request is waiting for a yes. Tell me what you want to research." : "अभी कोई अनुरोध आपकी हाँ का इंतज़ार नहीं कर रहा। बताइए क्या खोजना है।",
  /** On screen, under Scout, while it waits: what it heard, so a misheard word can be fixed without Scout repeating it aloud. */
  heard: (lang: VoiceLang, said: string) => (lang === "en-IN" ? `I heard: “${said}”` : `मैंने सुना: “${said}”`),
};
