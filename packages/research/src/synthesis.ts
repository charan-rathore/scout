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
  const listings = evidence.filter((e) => e.taskKind === "price_check" && e.attributes.priceInr && e.attributes.brand);
  if (!listings.length) return evidence;
  return evidence.map((e) => {
    if (e.taskKind !== "comparable_ads" || e.attributes.priceInr || !e.attributes.brand) return e;
    const brand = norm(e.attributes.brand);
    const hits = listings.filter((l) => {
      const lb = norm(l.attributes.brand);
      return lb && (brand.includes(lb) || lb.includes(brand));
    });
    if (!hits.length) return e;
    const cheapest = hits.reduce((a, b) => (a.attributes.priceInr! <= b.attributes.priceInr! ? a : b));
    const withPrice = { ...e, attributes: { ...e.attributes, priceInr: cheapest.attributes.priceInr } };
    const check = checkApplicability(withPrice, scope);
    const priceNote = `Price ₹${cheapest.attributes.priceInr} from a linked listing.`;
    if (check.applicability !== "active") return { ...withPrice, applicability: check.applicability, note: check.note };
    const base = e.applicability === "needs_check" ? "active" : e.applicability;
    return { ...withPrice, applicability: base, note: priceNote };
  });
}

/**
 * Deterministic synthesis. Patterns are counts over visible evidence, labelled
 * inferred; hypotheses are explicitly proposals. No model, so nothing to hallucinate.
 */
export function synthesise(evidence: EvidenceView[], scope: Scope): Insight[] {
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
        basis: talk.map((t) => t.id),
      });
    }
    const adsOn = ads.filter((a) => a.attributes.matchedTopics?.includes(topic));
    if (ads.length >= 2) {
      out.push({
        claimType: "inferred_pattern",
        text: `${adsOn.length} of ${ads.length} comparable ads address "${topic}" in their copy.`,
        basis: adsOn.map((a) => a.id),
      });
    }
    if (talk.length && adsOn.length < Math.max(1, ads.length / 2)) {
      out.push({
        claimType: "hypothesis",
        text: `Customers raise "${topic}" more often than ads answer it. Test an opening that names it in the first 3 seconds.`,
        basis: [...talk.slice(0, 3), ...adsOn.slice(0, 2)].map((e) => e.id),
      });
    }
  }
  const priced = ads.filter((a) => a.attributes.priceInr);
  if (scope.priceMax && priced.length) {
    out.push({
      claimType: "inferred_pattern",
      text: `${priced.length} comparable ad${priced.length === 1 ? "" : "s"} have a verified price under ₹${scope.priceMax}.`,
      basis: priced.map((p) => p.id),
    });
  }
  return out;
}
