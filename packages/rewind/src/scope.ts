import { createHash } from "node:crypto";
import { Scope, ScopePatch, TaskKind, type ScopeField } from "@scout/contracts";

/**
 * Which scope fields each research task reads. This table IS the cache
 * invalidation policy: a task reruns only when one of its fields changes.
 * Adding a task kind or a scope field means updating this table and its tests.
 */
export const TASK_DEPENDENCIES: Record<TaskKind, readonly ScopeField[]> = {
  comparable_ads: ["market", "category", "topics", "brandOrigin", "priceMax", "priceMin", "exclude"],
  // Customer complaints about white cast don't depend on the price cap of the ads we compare against.
  consumer_discussions: ["market", "category", "topics", "exclude"],
  price_check: ["market", "category", "topics", "brandOrigin", "priceMax", "priceMin"],
  // What people search for does not depend on a price cap or brand origin; excluded terms are filtered out of the queries.
  search_trends: ["market", "category", "topics", "exclude"],
};

/** Deterministic JSON: sorted keys, arrays sorted when order is not meaningful. */
export function stableStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(",")}}`;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Normalise a scope so semantically equal scopes hash equally ("White Cast" == "white cast"). */
export function normaliseScope(scope: Scope): Scope {
  const norm = (xs: string[]) => [...new Set(xs.map((x) => x.trim().toLowerCase()))].sort();
  return Scope.parse({
    ...scope,
    category: scope.category.trim().toLowerCase(),
    market: scope.market.toUpperCase(),
    topics: norm(scope.topics),
    exclude: norm(scope.exclude),
  });
}

export function taskCacheKey(kind: TaskKind, scope: Scope): string {
  const s = normaliseScope(scope);
  const picked: Record<string, unknown> = {};
  for (const f of TASK_DEPENDENCIES[kind]) picked[f] = s[f];
  return `${kind}:${sha256(stableStringify(picked)).slice(0, 24)}`;
}

/** Apply a patch. `null` clears an optional constraint; omitted fields are untouched. */
export function applyPatch(scope: Scope, patch: ScopePatch): Scope {
  const p = ScopePatch.parse(patch);
  const next: Record<string, unknown> = { ...scope };
  for (const [k, v] of Object.entries(p)) {
    if (v === null) delete next[k];
    else if (v !== undefined) next[k] = v;
  }
  return normaliseScope(Scope.parse(next));
}

export function changedFields(a: Scope, b: Scope): ScopeField[] {
  const na = normaliseScope(a);
  const nb = normaliseScope(b);
  const keys = new Set([...Object.keys(na), ...Object.keys(nb)]) as Set<ScopeField>;
  return [...keys].filter((k) => stableStringify(na[k]) !== stableStringify(nb[k])).sort();
}
