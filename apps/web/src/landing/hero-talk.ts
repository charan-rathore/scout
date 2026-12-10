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
  hinglish: "Namaste! Apni dukaan ka naam aur area boliye. Ya Google Maps ka link paste kar dijiye.",
  hindi: "नमस्ते! अपनी दुकान का नाम और इलाका बोलिए। या गूगल मैप्स का लिंक पेस्ट कर दीजिए।",
  english: "Hi! Tell me your shop's name and area, or paste its Google Maps link.",
};

export const HELP_SAID: Record<HeroLang, string> = {
  hinglish: "Koi baat nahi. Google Maps kholiye, apni dukaan dhoondhiye, Share dabaiye, phir Copy link. Yahan paste kar dijiye. Ya bas dukaan ka naam aur area bol dijiye.",
  hindi: "कोई बात नहीं। गूगल मैप्स खोलिए, अपनी दुकान ढूँढिए, शेयर दबाइए, फिर कॉपी लिंक। यहाँ पेस्ट कर दीजिए। या बस दुकान का नाम और इलाका बोल दीजिए।",
  english: "No problem. Open Google Maps, find your shop, tap Share, then Copy link, and paste it here. Or just say the shop's name and area.",
};

export const SEARCHING_SAID: Record<HeroLang, (shop: string) => string> = {
  hinglish: (s) => `Theek hai. ${s} ki gali padh raha hoon.`,
  hindi: (s) => `ठीक है। ${s} की गली पढ़ रहा हूँ।`,
  english: (s) => `Okay. Reading the street around ${s}.`,
};

export const TOO_SHORT_SAID: Record<HeroLang, string> = {
  hinglish: "Dukaan ka naam aur area dono boliye, jaise Ajanta Sweets, Civil Lines, Bareilly.",
  hindi: "दुकान का नाम और इलाका दोनों बोलिए, जैसे अजंता स्वीट्स, सिविल लाइन्स, बरेली।",
  english: "Say the shop's name and the area, like Ajanta Sweets, Civil Lines, Bareilly.",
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
