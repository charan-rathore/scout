import type { WeeklyMove } from "@scout/contracts";

/** Where a fact on the research card came from. Brands have their own mark; the rest get a plain drawn icon. */
export type Source =
  | "maps" | "meta" | "facebook" | "instagram" | "whatsapp" | "wikipedia" | "zomato" | "swiggy" | "youtube" | "tripadvisor" | "yelp" | "reddit"
  | "trends" | "quora" | "x"
  | "calendar" | "you" | "shop" | "web";

const BY_SITE: Array<[site: RegExp, source: Source]> = [
  [/(^|\.)facebook\.com$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)zomato\.com$/, "zomato"],
  [/(^|\.)swiggy\.com$/, "swiggy"],
  [/(^|\.)youtube\.com$/, "youtube"],
  [/(^|\.)tripadvisor\.(com|in|co\.\w+)$/, "tripadvisor"],
  [/(^|\.)yelp\.com$/, "yelp"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)wikipedia\.org$/, "wikipedia"],
  [/(^|\.)quora\.com$/, "quora"],
  [/(^|\.)(x|twitter)\.com$/, "x"],
  // shops with no mark Scout may show: a drawn bag, with the shop's name written beside it
  [/(^|\.)(amazon|flipkart|myntra|nykaa|meesho|ajio|jiomart|bigbasket|blinkit|zeptonow|tatacliq|snapdeal)\.(com|in|co\.in)$/, "shop"],
];

/** The source a link points at, read from its address. An unknown or unreadable address is just "the web". */
export function sourceOf(url: string): Source {
  let at: URL;
  try { at = new URL(url); } catch { return "web"; }
  const host = at.hostname.replace(/^www\./, "");
  if (host === "maps.google.com" || host === "maps.app.goo.gl" || (/^google\.[a-z.]+$/.test(host) && at.pathname.startsWith("/maps"))) return "maps";
  if (host === "facebook.com" && at.pathname.startsWith("/ads/library")) return "meta";
  if (/^trends\.google\.[a-z.]+$/.test(host)) return "trends";
  return BY_SITE.find(([site]) => site.test(host))?.[1] ?? "web";
}

/** Who to credit for one reason on the card. An owner's correction is theirs, never a review's. */
export function reasonSource(r: WeeklyMove["reasons"][number]): { mark: Source; name: string } {
  if (r.kind === "occasion") return { mark: "calendar", name: "Festival date" };
  if (r.kind === "street") return { mark: "meta", name: "Meta Ad Library" };
  if (r.kind === "reviews") return { mark: "maps", name: "Google Maps" };
  return r.text.startsWith("You said:") ? { mark: "you", name: "Your words" } : { mark: "maps", name: "Google reviews" };
}
