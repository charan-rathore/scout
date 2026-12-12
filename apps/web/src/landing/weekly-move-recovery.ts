/** An offline answer is useful only for the same shop query. Maps URLs can contain case-sensitive identifiers. */
export function savedMoveFor<T extends { query: string }>(saved: T | null, query: string): T | null {
  if (typeof saved?.query !== "string") return null;
  const normalize = (value: string) => {
    const trimmed = value.trim();
    return /^(?:https?:|www\.)/i.test(trimmed) ? trimmed : trimmed.normalize("NFC").replace(/\s+/g, " ").toLowerCase();
  };
  const current = normalize(query);
  return current && normalize(saved.query) === current ? saved : null;
}

/** A superseded lookup or closed page must not start another lookup when the network returns. */
export function retryMoveWhenOnline(target: EventTarget, signal: AbortSignal, retry: () => void): void {
  target.addEventListener("online", retry, { once: true, signal });
}

import type { HeroLang } from "./hero-talk";

/** The stream carries the actual failure code even when the HTTP response was 200. */
export function lookupRecovery(code: string | undefined, voice: HeroLang | null, attempts: number) {
  const needsDetails = code === "validation_failed";
  const prompt = needsDetails
    ? attempts === 0
      ? { hinglish: "Dukaan ka naam aur area phir se boliye.", hindi: "दुकान का नाम और इलाका फिर से बोलिए।", english: "Say the shop name and area again." }
      : { hinglish: "Aap Google Maps ka link bhi de sakte hain.", hindi: "आप गूगल मैप्स का लिंक भी दे सकते हैं।", english: "You can also paste a Google Maps link." }
    : { hinglish: "Abhi search nahi ho paayi. Thodi der baad phir koshish karein.", hindi: "अभी खोज पूरी नहीं हो पाई। थोड़ी देर बाद फिर कोशिश करें।", english: "I couldn't finish the search. Please try again later." };
  return { attempts: needsDetails ? attempts + 1 : 0, speech: voice ? prompt[voice] : null };
}
