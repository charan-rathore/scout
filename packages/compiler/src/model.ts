import { ResearchOp } from "@scout/contracts";
import { compileRules, extract, type CompileContext } from "./rules.js";

/** A replaceable model that proposes a ResearchOp as JSON. Never the source of truth. */
export interface IntentModel {
  readonly name: string;
  propose(text: string, ctx: CompileContext): Promise<unknown>;
}

export interface CompileResult {
  op: ResearchOp;
  source: "rules" | "model" | "model+guard";
  /** Constraints the guard had to put back because the model dropped or changed them. */
  repairs: string[];
}

/**
 * Hold a model proposal to the explicit constraints in the user's words.
 * Invariant: an explicit user constraint can't disappear through model regeneration.
 */
export function guardModelOp(text: string, proposed: ResearchOp): { op: ResearchOp; repairs: string[] } {
  const x = extract(text);
  const repairs: string[] = [];
  if (proposed.operation === "create_investigation") {
    const s = { ...proposed.scope };
    if (x.priceMax && s.priceMax !== x.priceMax) (s.priceMax = x.priceMax), repairs.push(`priceMax=${x.priceMax}`);
    if (x.priceMin && s.priceMin !== x.priceMin) (s.priceMin = x.priceMin), repairs.push(`priceMin=${x.priceMin}`);
    if (x.brandOrigin && s.brandOrigin !== x.brandOrigin) (s.brandOrigin = x.brandOrigin), repairs.push(`brandOrigin=${x.brandOrigin}`);
    for (const e of x.exclude) if (!s.exclude.includes(e)) s.exclude = [...s.exclude, e], repairs.push(`exclude+${e}`);
    return { op: ResearchOp.parse({ ...proposed, scope: s }), repairs };
  }
  if (proposed.operation === "revise_investigation") {
    const p = { ...proposed.scopePatch };
    if (x.priceMax !== undefined && p.priceMax !== x.priceMax) (p.priceMax = x.priceMax), repairs.push(`priceMax=${x.priceMax}`);
    if (x.priceMin !== undefined && p.priceMin !== x.priceMin) (p.priceMin = x.priceMin), repairs.push(`priceMin=${x.priceMin}`);
    if (x.brandOrigin && p.brandOrigin !== x.brandOrigin) (p.brandOrigin = x.brandOrigin), repairs.push(`brandOrigin=${x.brandOrigin}`);
    const preserve = [...new Set([...proposed.preserve, ...x.preserve])];
    if (preserve.length !== proposed.preserve.length) repairs.push(`preserve+${x.preserve.join(",")}`);
    return { op: ResearchOp.parse({ ...proposed, scopePatch: p, preserve }), repairs };
  }
  return { op: proposed, repairs };
}

/** Rules first; a model only adds value where rules asked for clarification on wording they don't know. */
export async function compile(text: string, ctx: CompileContext = {}, model?: IntentModel): Promise<CompileResult> {
  const ruled = compileRules(text, ctx);
  if (!model || ruled.operation !== "clarify" || ruled.reason === "conflicting_constraints") {
    return { op: ruled, source: "rules", repairs: [] };
  }
  try {
    const raw = await model.propose(text, ctx);
    const parsed = ResearchOp.safeParse(raw);
    if (!parsed.success) return { op: ruled, source: "rules", repairs: [] };
    const { op, repairs } = guardModelOp(text, parsed.data);
    return { op, source: repairs.length ? "model+guard" : "model", repairs };
  } catch {
    return { op: ruled, source: "rules", repairs: [] };
  }
}
