import type { EvidenceView, Scope } from "@scout/contracts";
import { checkApplicability } from "@scout/rewind";

export interface Insight {
  claimType: "inferred_pattern" | "hypothesis";
  text: string;
  basis: string[];
}

const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9& ]/g, "").trim();
const VISIBLE = new Set(["active", "reused", "preserved"]);

/**
 * Fill ad prices from price listings of the same brand, then re-check scope.
 * The price is copied with a note saying where it came from, never invented.
 */
export function reconcilePrices(evidence: EvidenceView[], scope: Scope): EvidenceView[] {
  return reconcile(evidence, scope).evidence;
}

function reconcile(evidence: EvidenceView[], scope: Scope) {
  const priceSources = new Map<string, string>();
  const listings = evidence.filter((e) => e.taskKind === "price_check" && e.attributes.priceInr && e.attributes.brand);
  if (!listings.length) return { evidence, priceSources };
  const reconciled = evidence.map((e) => {
    if (e.taskKind !== "comparable_ads" || e.attributes.priceInr || !e.attributes.brand) return e;
    const brand = norm(e.attributes.brand);
    const hits = listings.filter((l) => {
      const lb = norm(l.attributes.brand);
      return lb && (brand.includes(lb) || lb.includes(brand));
    });
    if (!hits.length) return e;
    const cheapest = hits.reduce((a, b) => (a.attributes.priceInr! <= b.attributes.priceInr! ? a : b));
    priceSources.set(e.id, cheapest.id);
    const withPrice = { ...e, attributes: { ...e.attributes, priceInr: cheapest.attributes.priceInr } };
    const check = checkApplicability(withPrice, scope);
    const priceNote = `Price ₹${cheapest.attributes.priceInr} from a linked listing.`;
    if (check.applicability !== "active") return { ...withPrice, applicability: check.applicability, note: check.note };
    const base = e.applicability === "needs_check" ? "active" : e.applicability;
    return { ...withPrice, applicability: base, note: priceNote };
  });
  return { evidence: reconciled, priceSources };
}

/** Join listings and synthesise from the same evidence snapshot. */
export function researchFindings(evidence: EvidenceView[], scope: Scope) {
  const joined = reconcile(evidence, scope);
  return { evidence: joined.evidence, insights: synthesise(joined.evidence, scope, joined.priceSources) };
}

/**
 * Deterministic synthesis. Patterns are counts over visible evidence, labelled
 * inferred; hypotheses are explicitly proposals. No model, so nothing to hallucinate.
 */
export function synthesise(
  evidence: EvidenceView[],
  scope: Scope,
  priceSources: ReadonlyMap<string, string> = new Map(),
): Insight[] {
  const visible = evidence.filter((e) => VISIBLE.has(e.applicability));
  const discussions = visible.filter((e) => e.taskKind === "consumer_discussions");
  const ads = visible.filter((e) => e.taskKind === "comparable_ads");
  const out: Insight[] = [];

  for (const topic of scope.topics) {
    const talk = discussions.filter((d) => d.attributes.matchedTopics?.includes(topic));
    if (discussions.length >= 2 && talk.length) {
      out.push({
        claimType: "inferred_pattern",
        text: `${talk.length} of ${discussions.length} customer posts mention "${topic}".`,
        basis: discussions.map((d) => d.id),
      });
    }
    const adsOn = ads.filter((a) => a.attributes.matchedTopics?.includes(topic));
    if (ads.length >= 2) {
      out.push({
        claimType: "inferred_pattern",
        text: `${adsOn.length} of ${ads.length} comparable ads address "${topic}" in their copy.`,
        basis: ads.map((a) => a.id),
      });
    }
    if (talk.length && adsOn.length < Math.max(1, ads.length / 2)) {
      out.push({
        claimType: "hypothesis",
        text: `Customers raise "${topic}" more often than ads answer it. Test an opening that names it in the first 3 seconds.`,
        basis: [...discussions, ...ads].map((e) => e.id),
      });
    }
  }
  // No angle was named, so there is no concern to count. Say what the ads themselves show: who is advertising, and who repeats.
  if (!scope.topics.length) {
    const byAdvertiser = new Map<string, { name: string; ads: EvidenceView[] }>();
    for (const ad of ads) {
      const name = ad.attributes.brand?.trim();
      if (!name) continue;
      const key = norm(name) || name.toLowerCase();
      const group = byAdvertiser.get(key) ?? { name, ads: [] };
      group.ads.push(ad);
      byAdvertiser.set(key, group);
    }
    const named = [...byAdvertiser.values()];
    const total = named.reduce((n, g) => n + g.ads.length, 0);
    if (total >= 3) {
      const repeats = named.filter((g) => g.ads.length >= 2).sort((a, b) => b.ads.length - a.ads.length || a.name.localeCompare(b.name));
      const lead = `${total} comparable ads come from ${named.length} ${named.length === 1 ? "advertiser" : "advertisers"}`;
      out.push({
        claimType: "inferred_pattern",
        text: repeats.length
          ? `${lead}. Most frequent: ${repeats.slice(0, 3).map((g) => `${g.name} (${g.ads.length})`).join(", ")}.`
          : `${lead}; none appears more than once.`,
        basis: named.flatMap((g) => g.ads.map((a) => a.id)),
      });
    }
  }
  const cap = scope.priceMax;
  const visibleIds = new Set(visible.map((row) => row.id));
  const priced = ads.filter((ad) => {
    const price = ad.attributes.priceInr;
    const source = priceSources.get(ad.id);
    return cap !== undefined && price !== undefined && price <= cap && (!source || visibleIds.has(source));
  });
  if (cap !== undefined && priced.length) {
    const basis = new Set<string>();
    for (const ad of priced) {
      basis.add(ad.id);
      const source = priceSources.get(ad.id);
      if (source) basis.add(source);
    }
    out.push({
      claimType: "inferred_pattern",
      text: `${priced.length} comparable ${priced.length === 1 ? "ad has" : "ads have"} a verified price at or below ₹${cap}.`,
      basis: [...basis],
    });
  }
  return out;
}
