import type { EvidenceView, TaskKind } from "@scout/contracts";
import { sourceOf, type Source } from "../landing/sources";

/** Where one finding was read: the mark to show, the source's name, and the place inside it (a subreddit, the app an ad ran on). */
export type FindingSource = { mark: Source; name: string; where?: string };

const NAME: Partial<Record<Source, string>> = {
  meta: "Meta Ad Library",
  facebook: "Facebook",
  instagram: "Instagram",
  youtube: "YouTube",
  reddit: "Reddit",
  quora: "Quora",
  x: "X",
  trends: "Google Trends",
  maps: "Google Maps",
  wikipedia: "Wikipedia",
  zomato: "Zomato",
  swiggy: "Swiggy",
  tripadvisor: "Tripadvisor",
  yelp: "Yelp",
};

const SHOP: Record<string, string> = {
  amazon: "Amazon",
  flipkart: "Flipkart",
  myntra: "Myntra",
  nykaa: "Nykaa",
  meesho: "Meesho",
  ajio: "AJIO",
  jiomart: "JioMart",
  bigbasket: "BigBasket",
  blinkit: "Blinkit",
  zeptonow: "Zepto",
  tatacliq: "Tata CLiQ",
  snapdeal: "Snapdeal",
};

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** The claim a tab is about. A row only names its claim when it differs ("Inferred" in a list of ads), since the tab already says it. */
export const TAB_CLAIM: Record<TaskKind, EvidenceView["claimType"]> = {
  comparable_ads: "observation",
  consumer_discussions: "anecdote",
  price_check: "observation",
  search_trends: "observation",
};

/** Replay's sample findings live under one made-up host; each path stands for the source it imitates. Named "(sample)" so replay stays labelled. */
const SAMPLE_HOST = "fixtures.scout.invalid";
const SAMPLE: Record<string, { mark: Source; name: string }> = {
  ads: { mark: "meta", name: "Meta Ad Library (sample)" },
  posts: { mark: "reddit", name: "Reddit (sample)" },
  listings: { mark: "shop", name: "Shop listing (sample)" },
};

export function findingSource(e: Pick<EvidenceView, "url" | "attributes">): FindingSource {
  const host = hostOf(e.url);
  const platform = e.attributes.platform?.trim();
  if (host === SAMPLE_HOST) {
    const kind = new URL(e.url).pathname.split("/")[1] ?? "";
    const s = SAMPLE[kind] ?? { mark: "web" as Source, name: "Sample data" };
    // the place inside it still helps: "r/IndianSkincareAddicts", or "Instagram" for an ad
    const where = platform && platform !== "Listing" && !/^(reddit|meta)$/i.test(platform) ? platform : undefined;
    return where ? { ...s, where } : { ...s };
  }
  const mark = sourceOf(e.url);
  let name: string;
  if (mark === "shop") {
    const shop = SHOP[host.split(".")[0] ?? ""] ?? host;
    name = platform && platform !== "Listing" && platform.toLowerCase().startsWith(shop.toLowerCase()) ? platform : shop;
  } else {
    name = NAME[mark] ?? (host || "The web");
  }
  // the place inside the source, when it says more than the name: "r/jaipur", or "Instagram" for an ad from the Meta Ad Library
  const where =
    platform && platform !== name && platform !== "Listing" && !/^reddit$/i.test(platform) && !(mark === "meta" && /^meta$/i.test(platform))
      ? platform
      : undefined;
  return where ? { mark, name, where } : { mark, name };
}

/** The distinct sources behind a list of findings, most findings first: what a tab shows beside its name. */
export function sourcesOf(list: Array<Pick<EvidenceView, "url" | "attributes">>): FindingSource[] {
  const n = new Map<string, { s: FindingSource; count: number }>();
  for (const e of list) {
    const s = findingSource(e);
    const key = `${s.mark}|${s.name}`;
    const had = n.get(key);
    if (had) had.count += 1;
    else n.set(key, { s: { mark: s.mark, name: s.name }, count: 1 });
  }
  return [...n.values()].sort((a, b) => b.count - a.count).map((v) => v.s);
}

/** "Reddit", "Reddit and YouTube", "Reddit, YouTube and 2 more". */
export function sourceNames(list: FindingSource[]): string {
  const names = list.map((s) => s.name);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}
