import type { InvestigationView, Said } from "@scout/contracts";

/**
 * Which language a reel is written in when nobody picked one: the language the owner asked in. An owner who says
 * "दिवाली के लिए reel बनाओ" gets a Hindi reel, not the English the account was set up with (owner, 13 Dec 2026).
 */
export type ReelLanguage = "hi-IN" | "en-IN";

const DEVANAGARI = /[ऀ-ॿ]/;

/**
 * Everyday Hindi glue words as people type them in English letters. None is an English word (so not "mere", "banana", "ho" or
 * "ye"), so one of them makes a sentence Hinglish ("Kesar kaju katli ke ads"), and a plain English sentence never has one.
 */
const HINGLISH = new Set([
  "hai", "hain", "hoga", "karo", "karna", "karni", "kariye", "kijiye", "banao", "banaiye", "chahiye", "chaahiye",
  "liye", "ke", "ka", "ki", "ko", "mein", "mujhe", "mera", "meri", "humara", "hamara", "hamari", "apna", "apni", "nahi", "nahin",
  "kya", "kaise", "kitna", "kitne", "aur", "bhi", "wala", "wali", "wale", "dukaan", "dukan", "accha", "acha", "achha", "thoda", "jaisa",
  "jaisi", "jaise", "abhi", "sirf", "sabse", "saath", "bolo", "batao", "dikhao", "dikhaiye", "chalo", "haan", "theek", "yeh", "woh",
]);

/** The language of something the owner said or typed: Devanagari or Roman Hinglish is Hindi, anything else English. */
export function ownerLanguage(text: string): ReelLanguage {
  if (DEVANAGARI.test(text)) return "hi-IN";
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((w) => HINGLISH.has(w)) ? "hi-IN" : "en-IN";
}

const saidLanguage = (said: Said): ReelLanguage => (said.lang === "hi-IN" || said.lang === "en-IN" ? said.lang : ownerLanguage(said.text));

/**
 * The language of the words that made this research: the revision's own, else those of the revision it came from. A
 * restore came from its target, not its parent (the revision it was restored from, whose words it undid); a button or
 * a plain change keeps the language of the request before it. Undefined when no revision in the line kept what was said.
 */
export function requestLanguage(view: Pick<InvestigationView, "revision" | "revisions">): ReelLanguage | undefined {
  const { revision } = view;
  if (revision.said) return saidLanguage(revision.said);
  const byNumber = new Map(view.revisions.map((r) => [r.number, r]));
  const seen = new Set([revision.number]);
  let n = revision.operation?.operation === "restore_revision" ? revision.operation.targetRevision : revision.parentNumber;
  while (n != null && !seen.has(n)) {
    seen.add(n);
    const r = byNumber.get(n);
    if (r?.said) return saidLanguage(r.said);
    n = r ? (r.restoredFrom ?? r.parentNumber) : null;
  }
  return undefined;
}
