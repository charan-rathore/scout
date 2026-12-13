import { siFacebook, siGoogle, siGooglemaps, siInstagram, siMeta, siQuora, siReddit, siSwiggy, siTripadvisor, siWhatsapp, siWikipedia, siX, siYelp, siYoutube, siZomato } from "simple-icons";
import type { Source } from "./sources";

// Simple Icons (CC0). The trademarks stay their owners'; a mark here only names where a fact was read.
const BRAND: Partial<Record<Source, { path: string; hex: string }>> = {
  maps: siGooglemaps, meta: siMeta, facebook: siFacebook, instagram: siInstagram, whatsapp: siWhatsapp, wikipedia: siWikipedia,
  zomato: siZomato, swiggy: siSwiggy, youtube: siYoutube, tripadvisor: siTripadvisor, yelp: siYelp, reddit: siReddit,
  // Google Trends has no mark of its own in Simple Icons; it is Google's, so it wears Google's, named "Google Trends" beside it
  trends: siGoogle, quora: siQuora, x: siX,
};

// No brand to show: a calendar, a person, a shopping bag and a globe, drawn as strokes so they never pass for a logo.
const DRAWN: Partial<Record<Source, string>> = {
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  you: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  shop: "M5 8h14l-1.2 12.5H6.2zM9 8V6.5a3 3 0 0 1 6 0V8",
  web: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
};

/** Always decorative: the source's name is written beside it. */
export function SourceMark({ of }: { of: Source }) {
  const brand = BRAND[of];
  // Zomato's mark is its wordmark, a thin band across the square: cropped to the band and drawn wide, or it can't be read.
  const [box, width, height] = of === "zomato" ? ["0 9.45 24 5.1", 38, 8] : ["0 0 24 24", 16, 16];
  return (
    <svg className="src-mark" data-source={of} viewBox={box} width={width} height={height} aria-hidden>
      {brand
        ? <path d={brand.path} fill={`#${brand.hex}`} />
        : <path d={DRAWN[of]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
