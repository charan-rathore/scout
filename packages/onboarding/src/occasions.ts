import type { Vertical } from "@scout/contracts";

/**
 * Dated selling occasions, December 2026 to April 2027. Dates were checked on 2026-12-05 against the listed sources; where sources
 * disagree or the date follows the moon, the entry says so. "sells" is Scout's rule of thumb for what a shop of that kind usually
 * pushes, to be confirmed by the owner, never presented as research.
 *
 * Extend this list before 1 April 2027 (a test fails when fewer than 60 days of occasions remain).
 */
export interface OccasionDef {
  name: string;
  date: string;
  sells: Partial<Record<Vertical, string>>;
  caveat?: string;
  source: string;
  /** Words that, if customers already use them, tie the shop's own praise to this occasion. */
  keywords?: string[];
}

const CAL = "https://calendarific.com/holidays/2027/IN";
const HINDU_2027 = "https://www.calendarlabs.com/2027-hindu-calendar";

export const OCCASIONS: readonly OccasionDef[] = [
  {
    name: "Christmas",
    date: "2026-12-25",
    sells: { bakery: "plum cake and Christmas cakes", cafe: "Christmas specials", restaurant: "Christmas dinner", boutique: "party wear", salon: "party looks" },
    source: "https://en.wikipedia.org/wiki/Christmas" /* fixed date */,
    keywords: ["cake", "plum", "cookies", "brownie", "hot chocolate"],
  },
  {
    name: "New Year",
    date: "2027-01-01",
    sells: { bakery: "New Year cakes", cafe: "New Year's Eve evenings", restaurant: "New Year's Eve dinner", mithai: "gift boxes", boutique: "party wear", salon: "party looks" },
    source: CAL,
    keywords: ["cake", "party", "gift", "box"],
  },
  {
    name: "Lohri",
    date: "2027-01-13",
    sells: { mithai: "rewri, gajak and til sweets" },
    caveat: "Mostly celebrated in Punjab, Haryana, Delhi and nearby.",
    source: "https://www.hindu-blog.com/2026/10/hindu-festivals-2027-calendar-important.html",
    keywords: ["gajak", "rewri", "revdi", "til", "chikki"],
  },
  {
    name: "Makar Sankranti / Pongal",
    date: "2027-01-14",
    sells: { mithai: "til-gud laddoo and chikki", restaurant: "Pongal specials", bakery: "til cookies" },
    caveat: "Sources list 14 or 15 January; the main day varies by region.",
    source: HINDU_2027,
    keywords: ["til", "laddoo", "ladoo", "chikki", "pongal", "gud", "jaggery"],
  },
  {
    name: "Republic Day",
    date: "2027-01-26",
    sells: { boutique: "long-weekend sale", restaurant: "holiday family meals" },
    source: CAL,
  },
  {
    name: "Vasant Panchami",
    date: "2027-02-11",
    sells: { mithai: "kesar and yellow sweets", boutique: "yellow outfits" },
    source: HINDU_2027,
    keywords: ["kesar", "boondi", "saffron"],
  },
  {
    name: "Valentine's Day",
    date: "2027-02-14",
    sells: { bakery: "heart cakes and pastries", cafe: "couple evenings", restaurant: "dinner for two", boutique: "date outfits", salon: "date-night looks" },
    source: "https://en.wikipedia.org/wiki/Valentine%27s_Day" /* fixed date */,
    keywords: ["cake", "pastry", "red velvet", "chocolate", "date"],
  },
  {
    name: "Maha Shivaratri",
    date: "2027-03-06",
    sells: { mithai: "fasting (vrat) sweets", restaurant: "vrat thali" },
    source: CAL,
    keywords: ["vrat", "makhana", "sabudana"],
  },
  {
    name: "Eid al-Fitr",
    date: "2027-03-10",
    sells: { mithai: "sevai and festive boxes", bakery: "Eid cookies and rusks", restaurant: "Eid feasts", boutique: "Eid outfits", salon: "Eid looks" },
    caveat: "Provisional: the date depends on the moon and may move by a day.",
    source: CAL,
    keywords: ["sevai", "sheer khurma", "biryani", "cookies"],
  },
  {
    name: "Holi",
    date: "2027-03-22",
    sells: { mithai: "gujiya and thandai", salon: "post-Holi hair and skin care", boutique: "white kurtas", restaurant: "Holi platters" },
    caveat: "Holika Dahan is the evening before.",
    source: HINDU_2027,
    keywords: ["gujiya", "thandai", "malpua"],
  },
  {
    name: "Ugadi / Gudi Padwa",
    date: "2027-04-07",
    sells: { mithai: "puran poli and obbattu/holige", restaurant: "Ugadi meals" },
    caveat: "Celebrated mainly in Karnataka, Andhra Pradesh, Telangana and Maharashtra.",
    source: HINDU_2027,
    keywords: ["puran poli", "holige", "obbattu"],
  },
];

/** The vertical a Google Maps category belongs to, by plain keyword. Unknown categories are "other" (Scout then asks). */
export function verticalOf(category: string | undefined): Vertical {
  const c = (category ?? "").toLowerCase();
  if (/sweet|mithai|halwai|mishtan/.test(c)) return "mithai";
  if (/baker|cake|patisser|pastry|confection/.test(c)) return "bakery";
  if (/caf[eé]|coffee|tea house|chai/.test(c)) return "cafe";
  if (/restaurant|dhaba|biryani|eatery|food|kitchen|tiffin|mess|diner|bistro/.test(c)) return "restaurant";
  if (/salon|beauty|parlou?r|spa|barber|nail/.test(c)) return "salon";
  if (/boutique|cloth|saree|sari|fashion|apparel|tailor|garment|ethnic wear/.test(c)) return "boutique";
  return "other";
}

const dayMs = 86_400_000;
const utcDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));

/** Occasions that matter to this vertical, from `today` up to `horizonDays` ahead (today included), nearest first. */
export function upcomingOccasions(vertical: Vertical, today: string, horizonDays = 21): Array<OccasionDef & { daysAway: number }> {
  const t = utcDay(today);
  return OCCASIONS.filter((o) => o.sells[vertical])
    .map((o) => ({ ...o, daysAway: Math.round((utcDay(o.date) - t) / dayMs) }))
    .filter((o) => o.daysAway >= 0 && o.daysAway <= horizonDays)
    .sort((a, b) => a.daysAway - b.daysAway);
}

/** Today in India (Asia/Kolkata), YYYY-MM-DD. */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}
