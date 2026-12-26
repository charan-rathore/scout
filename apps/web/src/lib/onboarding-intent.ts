import type { AccountType } from "./accounts";

/**
 * Onboarding by voice: the owner can say who they are instead of clicking. Rules only (no model): a handful of words in
 * English, Hindi and Hinglish, checked in an order that resolves overlaps ("I'm a marketer at an agency" is an agency).
 * Returns null when nothing clearly matches, so Scout asks again rather than guessing.
 */
const RULES: Array<[AccountType, RegExp]> = [
  ["agency", /\b(agency|agencies|clients?|client ke liye)\b|एजेंसी|क्लाइंट/i],
  ["freelancer", /\b(marketer|marketing (?:for|manager)|freelanc\w*|brand (?:i|we) (?:work|market)|brand market|performance|consultant)\b|मार्केटर|फ्रीलांस|ब्रांड (?:को )?(?:मार्केट|की मार्केटिंग)/i],
  ["business", /\b(my own|own business|apna|apni|meri|mera|shop|store|dukaan|dukan|cafe|café|restaurant|bakery|boutique|brand owner|i run|we run|i sell|we sell|business|khud ka|khud ki)\b|दुकान|ख़?खुद क[ाी]|ख़ुद क[ाी]|मेरी|मेरा|अपना|अपनी|बिज़नेस|बिजनेस|व्यापार/i],
];

export function roleFromSpeech(text: string): AccountType | null {
  const said = text.normalize("NFC").trim();
  if (!said) return null;
  for (const [role, rule] of RULES) if (rule.test(said)) return role;
  return null;
}

export interface SpokenLinks { website?: string; maps?: string }

/** Links in pasted or dictated text: the first Google Maps link and the first other web link. */
export function linksFromText(text: string): SpokenLinks {
  const out: SpokenLinks = {};
  for (const raw of text.match(/(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]{2,}(?:[/?#][^\s]*)?/gi) ?? []) {
    const link = raw.replace(/[),.;!?]+$/, "");
    if (isMapsLink(link)) out.maps ??= link;
    else out.website ??= link;
  }
  return out;
}

export function isMapsLink(link: string): boolean {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(link) ? link : `https://${link}`);
    const host = u.hostname.toLowerCase();
    if (host === "maps.app.goo.gl") return true;
    // The Google app's Share button. Usually a listing; the server follows it and treats a shared web page as a website.
    if (host === "share.google") return u.pathname.length > 1;
    if (host === "goo.gl") return u.pathname.startsWith("/maps");
    if (/^maps\.google\.(com|co\.in)$/.test(host)) return u.pathname.startsWith("/maps") ||
      (u.pathname === "/" && ["cid", "place_id", "query_place_id"].some((key) => Boolean(u.searchParams.get(key))));
    return /^(www\.)?google\.(com|co\.in)$/.test(host) && u.pathname.startsWith("/maps");
  } catch {
    return false;
  }
}

export const NOT_A_MAPS_LINK = "This isn’t a Google Maps link. Put your website in the box below.";

/**
 * Which of the two boxes to blame for a failed read. Undefined when the failure wasn't about reading a link (no
 * connection, a server fault), or when both are filled and nothing says which one it was.
 */
export function failedBox(error: unknown, website: string, maps: string): "website" | "maps" | undefined {
  const { status, code, message = "" } = (error ?? {}) as { status?: number; code?: string; message?: string };
  const refused = status === 400 && code === "validation_failed"; // the link reader turned it down
  const unread = status === 502 && code === "provider_unavailable"; // the business couldn't be read from it
  if (!refused && !unread) return undefined;
  if (!website || !maps) return website ? "website" : maps ? "maps" : undefined;
  // Refusals of a listing name Maps, the share link or the listing. "Not a website or a Maps link" is about the website:
  // the Maps box was already checked here.
  if (!refused) return undefined;
  return !/look like a website/i.test(message) && /maps|short link|share link|listing/i.test(message) ? "maps" : "website";
}
