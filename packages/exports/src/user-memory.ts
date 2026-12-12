/**
 * User memory (MEM-01): the log of what an owner said, asked and did, turned into markdown pages that link to each other, and into
 * the short digest the AI reads. Pure and deterministic: it runs each time the memory is read, so nothing has to run on a
 * schedule. The newest price for an item replaces the older one, and a voice line that became a request is listed once.
 */
import type { BusinessProfile, MemoryEvent, MemoryPage, ShopFact } from "@scout/contracts";

export interface MemoryInput {
  events: readonly MemoryEvent[];
  facts: readonly ShopFact[];
  profile?: Pick<BusinessProfile, "name" | "category" | "offerings" | "location"> | null;
}

/** What the AI is told about this shop. Small on purpose: it goes into every writing request. */
export interface MemoryDigest {
  /** Facts the owner stated. */
  told: string[];
  /** Things the owner said not to show or do. */
  avoid: string[];
  /** The owner's own recent words. */
  asked: string[];
  /** Opening lines of ads already written, so the next one is different. */
  usedHooks: string[];
  /** Measured results of posted reels. */
  results: string[];
}

export const HOOK_PREFIX = "Opens with: ";

/** Brackets would read as links, and a newline would break out of its list line. */
const plain = (s: string, max = 600) => {
  const t = s.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}₹]+/gu, " ").trim();

const IST_MS = 5.5 * 3600_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** India time, so "the day" is the owner's day. */
const ist = (at: string) => new Date(Date.parse(at) + IST_MS).toISOString();
const dayKey = (at: string) => ist(at).slice(0, 10);
const dayLabel = (key: string) => `${Number(key.slice(8, 10))} ${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
const when = (at: string) => `${dayLabel(dayKey(at))}, ${ist(at).slice(11, 16)}`;

const idSlug = (id: string) => id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(-60) || "x";
/** The page an event's thread lives on. */
export const threadSlug = (t: NonNullable<MemoryEvent["thread"]>) => `${t.type}-${idSlug(t.id)}`;

const newestFirst = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
const DUPLICATE_MS = 10 * 60_000;

/** Whether a spoken line and a request are one utterance: the line is sent on as the request a moment later. */
export const isSpokenTwin = (said: MemoryEvent, request: MemoryEvent) =>
  said.kind === "said" && request.kind === "asked" && !!said.words && !!request.words &&
  norm(said.words) === norm(request.words) && Math.abs(Date.parse(request.at) - Date.parse(said.at)) <= DUPLICATE_MS;

/** A spoken line is also sent as a request a moment later: keep the request. */
function dedupe(events: readonly MemoryEvent[]): MemoryEvent[] {
  const sorted = [...events].sort(newestFirst);
  const requests = sorted.filter((e) => e.kind === "asked");
  return sorted.filter((e) => !requests.some((r) => isSpokenTwin(e, r)));
}

interface Thread {
  slug: string;
  type: "research" | "ad" | "call";
  title: string;
  /** The research an ad came out of. */
  from?: string;
  events: MemoryEvent[]; // newest first
}

function threads(events: readonly MemoryEvent[]): Map<string, Thread> {
  const map = new Map<string, Thread>();
  for (const e of events) {
    if (!e.thread) continue;
    const slug = threadSlug(e.thread);
    const t = map.get(slug) ?? { slug, type: e.thread.type, title: "", events: [] };
    t.events.push(e);
    map.set(slug, t);
  }
  for (const t of map.values()) {
    const oldest = [...t.events].reverse();
    const titled = oldest.find((e) => e.thread!.title)?.thread!.title ?? oldest.find((e) => e.words)?.words ?? oldest[0]!.title;
    t.title = plain(titled, 80);
    const from = oldest.find((e) => e.thread!.from)?.thread!.from;
    if (from) t.from = `research-${idSlug(from)}`;
  }
  return map;
}

const KIND_HEADING: Record<ShopFact["kind"], string> = {
  product: "What you sell", price: "Prices", timing: "Timings", plan: "Plans", avoid: "Don't show", customer: "Customers", result: "Results", note: "Notes",
};

/** The newest price for each item wins; what it replaced stays visible. */
function currentFacts(facts: readonly ShopFact[]) {
  const seen = new Set<string>();
  const current: ShopFact[] = [];
  const earlier: ShopFact[] = [];
  for (const f of [...facts].sort(newestFirst)) {
    const item = f.kind === "price" ? norm(f.text.split(":")[0] ?? f.text) : undefined;
    const key = item ? `price:${item}:${norm(f.text.split(" per ")[1] ?? "")}` : `${f.kind}:${norm(f.text)}`;
    (seen.has(key) ? earlier : current).push(f);
    seen.add(key);
  }
  return { current, earlier };
}

const factLine = (f: ShopFact) =>
  `- ${plain(f.text, 400)} · ${dayLabel(dayKey(f.at))}${f.said ? ` · you said “${plain(f.said, 200)}”` : f.source === "owner" ? "" : ` · from ${f.source}`}`;

export function compileMemory({ events: raw, facts, profile }: MemoryInput): MemoryPage[] {
  const events = dedupe(raw);
  const byThread = threads(events);
  const link = (slug: string, label: string) => `[[${slug}|${plain(label, 90).replace(/\|/g, "/")}]]`;
  const title = (e: MemoryEvent) => `${plain(e.title, 160)}${e.replay ? " (sample)" : ""}`;
  const line = (e: MemoryEvent) => {
    const label = e.thread ? link(threadSlug(e.thread), title(e)) : title(e);
    return `- ${when(e.at)} · ${label}${e.words && e.kind !== "call" ? ` · “${plain(e.words, 240)}”` : ""}`;
  };
  const list = (items: string[], empty: string) => (items.length ? items.join("\n") : `_${empty}_`);
  const back = `\n\n${link("index", "All pages")}`;
  const ofType = (type: Thread["type"]) => [...byThread.values()].filter((t) => t.type === type).sort((a, b) => b.events[0]!.at.localeCompare(a.events[0]!.at));

  const asks = events.filter((e) => e.kind === "said" || e.kind === "asked");
  const acts = events.filter((e) => e.kind === "did" || e.kind === "made");
  const calls = ofType("call");
  const ads = ofType("ad");
  const { current, earlier } = currentFacts(facts);
  const days = [...new Set(events.map((e) => dayKey(e.at)))];
  const avoid = current.filter((f) => f.kind === "avoid");

  const who = profile
    ? [
        `- ${plain(profile.name, 120)}${profile.category ? ` · ${plain(profile.category, 80)}` : ""}${profile.location?.city ? ` · ${plain(profile.location.city, 80)}` : ""}`,
        ...(profile.offerings.length ? [`- Sells: ${plain(profile.offerings.join(", "), 400)}`] : []),
      ].join("\n")
    : "_No business profile yet._";

  const pages: MemoryPage[] = [];
  const page = (slug: string, heading: string, body: string) => pages.push({ slug, title: heading.slice(0, 200), markdown: `# ${heading}\n\n${body}${slug === "index" ? "" : back}` });

  page("index", profile ? `${plain(profile.name, 100)}: shop memory` : "Shop memory", [
    "> What you said and did in Scout, and what Scout made for you. Only this workspace can see it.",
    `## Who you are\n\n${who}`,
    ...(avoid.length ? [`## Don't show\n\n${avoid.map((f) => `- ${plain(f.text, 300)}`).join("\n")}`] : []),
    `## Lately\n\n${list(events.slice(0, 8).map(line), "Nothing yet. Ask Scout something, or make an ad.")}`,
    `## Pages\n\n${[
      `- ${link("shop", "What you told Scout")} · ${current.length}`,
      `- ${link("asks", "What you asked")} · ${asks.length}`,
      `- ${link("calls", "Calls")} · ${calls.length}`,
      `- ${link("ads", "Ads")} · ${ads.length}`,
      `- ${link("activity", "What you did")} · ${acts.length}`,
    ].join("\n")}`,
    ...(days.length ? [`## Days\n\n${days.slice(0, 30).map((d) => `- ${link(`day-${d}`, dayLabel(d))} · ${events.filter((e) => dayKey(e.at) === d).length}`).join("\n")}`] : []),
  ].join("\n\n"));

  const kinds = [...new Set(current.map((f) => f.kind))];
  page("shop", "What you told Scout", [
    ...(kinds.length
      ? kinds.map((k) => `## ${KIND_HEADING[k]}\n\n${current.filter((f) => f.kind === k).map(factLine).join("\n")}`)
      : ["_Nothing yet. Tell Scout a price, your timings or a festival plan._"]),
    ...(earlier.length ? [`## Replaced by something newer\n\n${earlier.map(factLine).join("\n")}`] : []),
  ].join("\n\n"));

  page("asks", "What you asked", list(asks.map(line), "Nothing yet."));
  page("activity", "What you did", list(acts.map(line), "Nothing yet."));
  page("calls", "Calls", list(calls.map((t) => `- ${when(t.events[0]!.at)} · ${link(t.slug, t.title)}`), "No calls yet."));
  page("ads", "Ads", [
    list(ads.map((t) => `- ${when(t.events[0]!.at)} · ${link(t.slug, t.title)}`), "No ads yet."),
    ...(acts.some((e) => !e.thread && /reel/i.test(e.title)) ? [`## Posted and measured\n\n${acts.filter((e) => !e.thread && /reel/i.test(e.title)).map(line).join("\n")}`] : []),
  ].join("\n\n"));

  /** Everything an event holds: the owner's words first, then what Scout made, each labelled. */
  const full = (e: MemoryEvent) => [
    `## ${when(e.at)} · ${title(e)}`,
    // a call's transcript already holds the owner's lines
    ...(e.words && !(e.kind === "call" && e.detail?.length) ? [`**You:** ${e.words.split("\n").map((l) => plain(l, 2000)).filter(Boolean).join(" / ")}`] : []),
    ...(e.detail?.length ? [e.detail.map((d) => `- ${plain(d, 600)}`).join("\n")] : []),
  ].join("\n\n");

  for (const t of byThread.values()) {
    const made = t.type === "research" ? ads.filter((a) => a.from === t.slug) : [];
    page(t.slug, t.title, [
      ...(t.from && byThread.has(t.from) ? [`From ${link(t.from, byThread.get(t.from)!.title)}`] : []),
      ...[...t.events].reverse().map(full),
      ...(made.length ? [`## Ads made from this\n\n${made.map((a) => `- ${link(a.slug, a.title)}`).join("\n")}`] : []),
    ].join("\n\n"));
  }
  // research that only ever produced an ad still needs its page, so the ad's link lands somewhere
  for (const a of ads) {
    if (!a.from || byThread.has(a.from) || pages.some((p) => p.slug === a.from)) continue;
    page(a.from, "Research behind an ad", `## Ads made from this\n\n${ads.filter((x) => x.from === a.from).map((x) => `- ${link(x.slug, x.title)}`).join("\n")}`);
  }
  for (const d of days.slice(0, 30)) page(`day-${d}`, dayLabel(d), events.filter((e) => dayKey(e.at) === d).map(line).join("\n"));
  return pages;
}

const unique = (items: string[], max: number, length: number) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const t = plain(item, length);
    const k = norm(t);
    // what was forgotten leaves a marker on its page, which tells the AI nothing
    if (!k || k === "forgotten" || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
    if (out.length === max) break;
  }
  return out;
};

/**
 * The part of the memory the AI reads: the owner's facts and words, and the hooks already used. Recorded samples are left out, and
 * so is anything other people wrote (saved pages, the other side of a call).
 */
export function memoryDigest({ events, facts }: Pick<MemoryInput, "events" | "facts">): MemoryDigest | undefined {
  const real = dedupe(events).filter((e) => !e.replay);
  const { current } = currentFacts(facts);
  const digest: MemoryDigest = {
    told: unique(current.filter((f) => f.kind !== "avoid").map((f) => f.text), 12, 160),
    avoid: unique(current.filter((f) => f.kind === "avoid").map((f) => f.text), 6, 160),
    asked: unique(real.filter((e) => e.words && (e.kind === "asked" || e.kind === "said" || e.kind === "call")).flatMap((e) => e.words!.split("\n")), 6, 160),
    usedHooks: unique(real.flatMap((e) => (e.detail ?? []).filter((d) => d.startsWith(HOOK_PREFIX)).map((d) => d.slice(HOOK_PREFIX.length))), 5, 160),
    results: unique(real.filter((e) => e.title === "Instagram results").flatMap((e) => e.detail ?? []), 3, 200),
  };
  return Object.values(digest).some((v) => v.length) ? digest : undefined;
}
