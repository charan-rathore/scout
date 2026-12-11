/**
 * The hero's spoken conversation, as pure rules (tested): what Scout says first, how it reads what the owner said,
 * and the shops it suggests trying. No model decides anything here, so it is fast and never makes up a shop.
 */

export type HeroLang = "hinglish" | "hindi" | "english";

export const HERO_LANGS: Array<{ id: HeroLang; label: string; recognise: "hi-IN" | "en-IN"; speak: "hi-IN" | "en-IN" }> = [
  // Hinglish is recognised as Indian English so shop names come back in Latin letters, the way Google Maps lists them.
  { id: "hinglish", label: "Hinglish", recognise: "en-IN", speak: "hi-IN" },
  { id: "hindi", label: "हिन्दी", recognise: "hi-IN", speak: "hi-IN" },
  { id: "english", label: "English", recognise: "en-IN", speak: "en-IN" },
];

/** Real shops people know, to show what a search looks like. All but the last three were run end to end on 11 Dec. */
export const TRY_SHOPS = [
  "Haldiram's, Chandni Chowk, Delhi",
  "Brahmins' Coffee Bar, Basavanagudi, Bengaluru",
  "Karachi Bakery, Banjara Hills, Hyderabad",
  "Ajanta Sweets, Civil Lines, Bareilly",
  "Anand Sweets, Jayanagar, Bengaluru",
  "Vidyarthi Bhavan, Gandhi Bazaar, Bengaluru",
  "Theobroma, Bandra West, Mumbai",
  "Chitale Bandhu, Deccan Gymkhana, Pune",
  "Laxmi Misthan Bhandar, Johari Bazaar, Jaipur",
  "Grand Sweets, Adyar, Chennai",
] as const;

export const GREETING: Record<HeroLang, string> = {
  hinglish: "Namaste ji! Main Scout. Dukaan ka naam aur area boliye, baaki main dekh leta hoon.",
  hindi: "नमस्ते जी! मैं Scout। दुकान का नाम और इलाका बोलिए, बाकी मैं देख लेता हूँ।",
  english: "Namaste! I'm Scout. Tell me your shop's name and area, and I'll take it from there.",
};

export const SEARCHING_SAID: Record<HeroLang, (shop: string) => string> = {
  hinglish: (s) => `Haan ji, ${s}. Ek second, aas-paas dekh raha hoon.`,
  hindi: (s) => `हाँ जी, ${s}। एक सेकंड, आसपास देख रहा हूँ।`,
  english: (s) => `Got it, ${s}. One second, I'm looking around.`,
};

export const TOO_SHORT_SAID: Record<HeroLang, string> = {
  hinglish: "Naam ke saath area bhi boliye. Jaise, Ajanta Sweets, Civil Lines.",
  hindi: "नाम के साथ इलाका भी बोलिए। जैसे, अजंता स्वीट्स, सिविल लाइन्स।",
  english: "Add the area too. Like, Ajanta Sweets, Civil Lines.",
};

export type Heard =
  | { kind: "help" }
  | { kind: "shop"; query: string }
  | { kind: "short" }
  | { kind: "empty" };

const HELP = /\b(link|kaise|kaha|kahan|kidhar|pata nahi|nahi pata|how|help|madad|samajh|maps)\b|लिंक|कैसे|कहाँ|पता नहीं|मदद/i;
const FILLER = /^(haan|han|ji|hmm+|umm+|ok(ay)?|accha|acha|theek hai|yes|no|nahi|हाँ|जी|ठीक है)[.!?, ]*$/i;
/** Words people say before the name: "meri dukaan ka naam ... hai", "my shop is ...". */
const LEAD = /^(meri|mera|hamari|hamara|my|our)\s+(dukaan|dukan|shop|store)\s+(ka naam\s+)?(is\s+|hai\s+)?|^(dukaan|shop)\s+(ka naam\s+)?|\s+(hai|he)\s*[.!]?$/gi;

/** Read one spoken turn. Pure, so tested. A shop query keeps the owner's words (minus "meri dukaan ka naam ... hai"). */
export function readHeard(said: string): Heard {
  const s = said.trim().replace(/\s+/g, " ");
  if (!s) return { kind: "empty" };
  if (/^https?:\/\//i.test(s)) return { kind: "shop", query: s };
  if (HELP.test(s) && !/,/.test(s)) return { kind: "help" };
  if (FILLER.test(s)) return { kind: "short" };
  const query = s.replace(LEAD, "").trim().replace(/[.!?]+$/, "");
  return query.split(" ").length < 2 && query.length < 8 ? { kind: "short" } : { kind: "shop", query };
}

/** Speech recognisers drop commas: "ajanta sweets civil lines bareilly" still searches fine, so leave it as said. */
export const isMapsLink = (s: string) => /^(https?:\/\/)?(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps|maps\.google\.)/i.test(s.trim());

/**
 * Scout speaking up while it works, the way a helper beside you would: once when the shop is found, once when the
 * customers' words are in. Only after a spoken question (someone who typed is reading, not listening).
 */
export const FOUND_SAID: Record<HeroLang, (shop: string, where?: string) => string> = {
  hinglish: (s, w) => `Mil gayi! ${s}${w ? `, ${w}` : ""}. Ab padosiyon ko dekhta hoon.`,
  hindi: (s, w) => `मिल गई! ${s}${w ? `, ${w}` : ""}। अब पड़ोसियों को देखता हूँ।`,
  english: (s, w) => `Found you: ${s}${w ? `, ${w}` : ""}. Now checking the neighbours.`,
};
export const HEARD_CUSTOMERS_SAID: Record<HeroLang, (phrase: string) => string> = {
  hinglish: (p) => `Arre, customers baar baar "${p}" bolte hain. Yeh kaam ki baat hai.`,
  hindi: (p) => `अरे, ग्राहक बार बार "${p}" बोलते हैं। यह काम की बात है।`,
  english: (p) => `Customers keep saying "${p}". That's worth knowing.`,
};
/** The first part of an address, "Kali Bari Road" from "Kali Bari Road, Shyam Ganj, Bareilly 243005". */
export const streetOf = (address?: string) => address?.split(",")[0]?.trim().replace(/^\d+[,\s]*/, "") || undefined;

/**
 * Which language the owner is using, from what they said or typed, so there is no language switch to find.
 * Devanagari is Hindi. Roman letters with everyday Hindi words ("meri dukaan", "kya", "hai") are Hinglish. Otherwise
 * English. A bare shop name and area says nothing either way: keep the language Scout was already using.
 */
const HINGLISH_WORDS = /\b(hai|hain|hoon|hu|kya|kaise|kahan|mera|meri|mere|apna|apni|dukaan|dukan|ka|ki|ke|ko|se|mein|aur|bhi|ji|bhai|wala|wali|wale|nahi|nahin|haan|achha|accha|batao|bataiye|boliye|chahiye|is|hafte|kuch|yahan|wahan)\b/gi;
export function heroLangOf(said: string, current: HeroLang = "hinglish"): HeroLang {
  if (/[ऀ-ॿ]/.test(said)) return "hindi";
  const words = said.toLowerCase().match(/[a-z]+/g) ?? [];
  if (words.length < 3) return current;
  const hindiWords = (said.match(HINGLISH_WORDS) ?? []).length;
  if (hindiWords >= 2 || hindiWords / words.length >= 0.25) return "hinglish";
  return /\b(the|is|my|what|should|this|week|sell|shop|where|how|i)\b/i.test(said) && hindiWords === 0 ? "english" : current;
}
