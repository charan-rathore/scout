import type { Scope } from "@scout/contracts";

/** The request as Scout understood it, as short readable chips: what it is searching for right now. */
export function scopeChips(scope: Pick<Scope, "category" | "topics" | "brandOrigin" | "priceMax" | "priceMin" | "exclude">): string[] {
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  const chips: string[] = [scope.category, ...scope.topics];
  if (scope.brandOrigin === "indian") chips.push("Indian brands only");
  if (scope.priceMin && scope.priceMax) chips.push(`${inr(scope.priceMin)} to ${inr(scope.priceMax)}`);
  else if (scope.priceMax) chips.push(`under ${inr(scope.priceMax)}`);
  else if (scope.priceMin) chips.push(`above ${inr(scope.priceMin)}`);
  for (const e of scope.exclude) chips.push(`not ${e}`);
  return chips;
}
