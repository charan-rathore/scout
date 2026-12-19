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

const YES_CORE =
  /\b(yes|yeah|yea|yep|yup|ya|sure|ok|okay|okk|alright|right|correct|fine|good|go|go ahead|proceed|continue|start|begin|do it|haan|han|haa|ha|hanji|haanji|theek|thik|bilkul|zaroor|zarur|jaroor|jarur|shuru|karo|kar do|kardo|kariye|kijiye|chalo|chaliye|sahi)\b|हाँ|हां|हा|ठीक|बिलकुल|बिल्कुल|ज़रूर|जरूर|शुरू|करो|करिए|कीजिए|चलो|चलिए|सही/u;

const YES_TOKENS = new Set([
  "yes", "yeah", "yea", "yep", "yup", "ya", "sure", "ok", "okay", "okk", "alright", "all", "right",
  "correct", "fine", "good", "please", "go", "ahead", "proceed", "continue", "start", "begin",
  "do", "it", "this", "that", "now", "the", "a", "research", "search", "reel", "run", "shall", "i",
  "haan", "han", "haa", "ha", "hanji", "haanji", "ji", "theek", "thik", "hai", "bilkul",
  "zaroor", "zarur", "jaroor", "jarur", "shuru", "karo", "kar", "kardo", "kariye", "kijiye",
  "chalo", "chaliye", "sahi", "abhi", "isko", "yeh", "ye",
  "हाँ", "हां", "हा", "जी", "ठीक", "है", "बिलकुल", "बिल्कुल", "ज़रूर", "जरूर",
  "शुरू", "करो", "कर", "दो", "करिए", "कीजिए", "चलो", "चलिए", "सही", "अभी", "यह", "रिसर्च", "सर्च", "रील",
]);

const NO_CORE =
  /\b(no|nope|nah|nahi|nahin|nai|mat|ruko|rukiye|rehne do|cancel|stop|dont|don't|wait|not|later)\b|नहीं|नही|मत|रुको|रुकिए|रहने दो/u;

const NO_TOKENS = new Set([
  "no", "nope", "nah", "nahi", "nahin", "nai", "mat", "ruko", "rukiye", "rehne", "do",
  "cancel", "stop", "dont", "don't", "wait", "not", "now", "later", "please", "ji", "karo", "kar",
  "it", "this", "that",
  "नहीं", "नही", "मत", "रुको", "रुकिए", "रहने", "दो", "जी", "करो", "कर", "अभी",
]);

const CORRECTION_WORDS =
  /\b(but|instead|rather|except|change|switch|replace|update|edit|modify|use|make|create|find|check|focus|only|under|below|above|over|lekin|par|magar|bajaaye|bajaye|badal|badlo|sirf)\b|लेकिन|मगर|बजाय|बदल|सिर्फ/u;

const YES_START_FOR =
  /^(?:yes|yeah|yea|yep|yup|ya|ok|okay|okk|sure|alright|haan|han|haa|ha|haanji|hanji|हाँ|हां|हा)(?:\s+(?:please|ji|जी))*\s+(?:start|begin|proceed(?:\s+with)?|run|shuru\s+kar(?:o|do|iye)?|शुरू\s+कर(?:ो|िए)?)\s+(?:the\s+|this\s+|that\s+|ye\s+|yeh\s+|यह\s+)?(?:research|search|reel|रिसर्च)(?:\s+(?:for|on|about|ka|ki|ke|के\s+लिए)\s+.+)?$/u;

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
 *  - "yes": a complete go-ahead phrase ("Start the research.", "haan shuru karo", "हाँ जी", "go ahead");
 *  - "no": a complete short rejection ("nahi", "ruko", "cancel");
 *  - "unclear": a couple of words that are neither ("hmm", "kya?"), or conflicting ("haan nahi"): ask again;
 *  - "new": a substantive request or correction ("Please research Ajanta Sweets in Jaipur", "Yes but use Mumbai instead").
 */
export function confirmAnswer(text: string): ConfirmAnswer {
  const t = withoutEcho(squash(text));
  if (!t) return "unclear";
  // A price or count changes the readback, even after “yes, start the research for…”.
  if (/\p{N}|₹/u.test(text)) return "new";
  const tokens = t.split(" ");
  const words = tokens.length;
  const hasYes = YES_CORE.test(t);
  const hasNo = NO_CORE.test(t);
  if (hasYes && hasNo) return words <= 3 ? "unclear" : "new";
  if (CORRECTION_WORDS.test(t)) return words <= 2 ? "unclear" : "new";
  if (hasNo && !hasYes && tokens.every((w) => NO_TOKENS.has(w))) return "no";
  if (hasYes && !hasNo && (tokens.every((w) => YES_TOKENS.has(w)) || (YES_START_FOR.test(t) && words <= 10))) return "yes";
  if (words <= 2) return "unclear";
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
