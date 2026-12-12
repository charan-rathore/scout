import type { Applicability, Evidence, Scope } from "@scout/contracts";

export interface ApplicabilityResult {
  applicability: Applicability;
  note?: string;
}

const contains = (hay: string, needle: string) => hay.toLowerCase().includes(needle.toLowerCase());

/**
 * Explicit checks only: price, currency, country, brand origin, negation.
 * Semantic similarity may *suggest* reuse elsewhere; it never decides scope here.
 * Unknown attributes are reported as needs_check, never assumed to pass.
 */
export function checkApplicability(ev: Evidence, scope: Scope): ApplicabilityResult {
  const a = ev.attributes;
  const text = `${ev.title} ${ev.snippet} ${a.brand ?? ""}`;

  for (const x of scope.exclude) {
    if (contains(text, x)) return { applicability: "excluded", note: `Mentions "${x}", which you excluded.` };
  }
  if (a.country && a.country.toUpperCase() !== scope.market.toUpperCase()) {
    return { applicability: "excluded", note: `From ${a.country}, outside ${scope.market}.` };
  }

  // A search phrase has no price, and searching for a product is demand, not a brand. Only a search that names a brand from abroad
  // is out of an Indian-brands-only scope; the trends card tags only brands it knows, so an untagged search is unbranded.
  if (ev.taskKind === "search_trends") {
    if (scope.brandOrigin === "indian" && a.brandOrigin === "international") return { applicability: "excluded", note: "Names a brand from abroad." };
    return { applicability: "active" };
  }

  // Price and brand constraints apply to products, not to what customers say.
  if (ev.taskKind !== "consumer_discussions") {
    if (scope.brandOrigin === "indian") {
      if (a.brandOrigin === "international") return { applicability: "excluded", note: "Not an Indian brand." };
      if (!a.brandOrigin || a.brandOrigin === "unknown") {
        return { applicability: "needs_check", note: "Brand origin not confirmed." };
      }
    }
    if (scope.priceMax !== undefined || scope.priceMin !== undefined) {
      if (a.priceInr === undefined) return { applicability: "needs_check", note: "Price not verified yet." };
      if (scope.priceMax !== undefined && a.priceInr > scope.priceMax) {
        return { applicability: "excluded", note: `₹${a.priceInr} is above your ₹${scope.priceMax} cap.` };
      }
      if (scope.priceMin !== undefined && a.priceInr < scope.priceMin) {
        return { applicability: "excluded", note: `₹${a.priceInr} is below your ₹${scope.priceMin} minimum.` };
      }
    }
  }
  return { applicability: "active" };
}
