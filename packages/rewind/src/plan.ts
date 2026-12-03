import { TASK_LABEL, type Scope, type TaskDecision, type TaskKind } from "@scout/contracts";
import { TASK_DEPENDENCIES, changedFields, taskCacheKey } from "./scope.js";

export interface PlanInput {
  /** Scope of the base revision, or null when creating. */
  previous: Scope | null;
  next: Scope;
  /** Task kinds the investigation already tracks. */
  existingTasks: TaskKind[];
  requested: TaskKind[];
  preserve: TaskKind[];
  /** cacheKey → revision number whose run completed that exact task. */
  completed: ReadonlyMap<string, number>;
  /** kind → cacheKey that produced the evidence the base revision showed. */
  previousKeys: ReadonlyMap<TaskKind, string>;
}

const ORDER: TaskKind[] = ["comparable_ads", "consumer_discussions", "price_check"];

/**
 * Decide, per task, whether to run, reuse or preserve. Pure and deterministic:
 * the same inputs always give the same plan, which is what makes revisions explainable.
 */
export function planTasks(input: PlanInput): TaskDecision[] {
  const kinds = ORDER.filter((k) => input.existingTasks.includes(k) || input.requested.includes(k));
  const changed = input.previous ? changedFields(input.previous, input.next) : [];

  return kinds.map((kind): TaskDecision => {
    const cacheKey = taskCacheKey(kind, input.next);
    const deps = TASK_DEPENDENCIES[kind].filter((f) => changed.includes(f));
    const doneAt = input.completed.get(cacheKey);
    const forced = input.requested.includes(kind) && input.previous !== null && deps.length > 0;

    const previousKey = input.previousKeys.get(kind);
    const previousDoneAt = previousKey === undefined ? undefined : input.completed.get(previousKey);
    if (input.preserve.includes(kind) && previousKey !== undefined && previousDoneAt !== undefined) {
      // Preserve the actual successful source, including an earlier explicitly preserved scope.
      return previousKey === cacheKey
        ? { kind, action: "reuse", cacheKey, changedDependencies: [], reusedFromRevision: previousDoneAt }
        : { kind, action: "preserve", cacheKey: previousKey, changedDependencies: deps };
    }
    if (doneAt !== undefined && !forced) {
      return { kind, action: "reuse", cacheKey, changedDependencies: [], reusedFromRevision: doneAt };
    }
    return { kind, action: "run", cacheKey, changedDependencies: deps };
  });
}

const fmtInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Plain-language lines for the revision history. No Git words. */
export function summarise(previous: Scope | null, next: Scope, plan: TaskDecision[], previousKinds: TaskKind[] = []): string[] {
  const lines: string[] = [];
  if (!previous) {
    lines.push(`Started: ${next.objective}`);
  } else {
    for (const f of changedFields(previous, next)) {
      if (f === "priceMax") lines.push(next.priceMax ? `Price capped at ${fmtInr(next.priceMax)}.` : "Price cap removed.");
      else if (f === "priceMin") lines.push(next.priceMin ? `Minimum price ${fmtInr(next.priceMin)}.` : "Minimum price removed.");
      else if (f === "brandOrigin") lines.push(next.brandOrigin === "indian" ? "Indian brands only." : "All brands included.");
      else if (f === "topics") lines.push(`Angle: ${next.topics.join(", ") || "none"}.`);
      else if (f === "category") lines.push(`Category changed to ${next.category}.`);
      else if (f === "market") lines.push(`Market changed to ${next.market}.`);
      else if (f === "exclude") lines.push(`Excluding: ${next.exclude.join(", ") || "nothing"}.`);
      else if (f === "objective") lines.push("Objective updated.");
    }
  }
  for (const d of plan) {
    const label = TASK_LABEL[d.kind];
    if (!previous) continue;
    if (d.action === "reuse") lines.push(`${label} retained.`);
    else if (d.action === "preserve") lines.push(`${label} kept as you asked.`);
    else if (d.action === "run") {
      const added = previousKinds.length > 0 && !previousKinds.includes(d.kind);
      lines.push(added ? `${label} added.` : `${label} ${d.changedDependencies.length ? "need refreshing" : "will run"}.`);
    }
  }
  return lines;
}
