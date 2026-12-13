import { ResearchOp } from "@scout/contracts";
import { DEFAULT_TASKS, compileRules, extract, tidyOp, wantsMade, type CompileContext } from "./rules.js";

const DEVANAGARI = /[\u0900-\u097F]/;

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
 * Hold a model proposal to what the user actually said. Rules verify, the model never overrides them:
 * explicit prices, brand origin, exclusions, "keep" tasks, the category the rules recognise, and the
 * revision the conversation is on are all put back if the model dropped or changed them.
 */
export function guardModelOp(text: string, proposed: ResearchOp, ctx: CompileContext = {}): { op: ResearchOp; repairs: string[] } {
  const x = extract(text);
  const repairs: string[] = [];
  if (proposed.operation === "create_investigation") {
    const s = { ...proposed.scope };
    if (x.priceMax && s.priceMax !== x.priceMax) (s.priceMax = x.priceMax), repairs.push(`priceMax=${x.priceMax}`);
    if (x.priceMin && s.priceMin !== x.priceMin) (s.priceMin = x.priceMin), repairs.push(`priceMin=${x.priceMin}`);
    if (x.brandOrigin && s.brandOrigin !== x.brandOrigin) (s.brandOrigin = x.brandOrigin), repairs.push(`brandOrigin=${x.brandOrigin}`);
    if (x.category && s.category !== x.category) (s.category = x.category), repairs.push(`category=${x.category}`);
    // The searches use the category and the first topic as written, and ad libraries and search engines index English: a model that
    // copies Hindi words ("cadbury की ad reels") finds nothing. Such a subject becomes the rules' own, or the owner's business.
    if (DEVANAGARI.test(s.category)) {
      const plain = [x.subject, ctx.business?.category].find((c) => c && !DEVANAGARI.test(c));
      if (plain) (s.category = plain), repairs.push(`category=${plain}`);
    }
    const searchable = s.topics.filter((t) => !DEVANAGARI.test(t));
    if (searchable.length !== s.topics.length) (s.topics = searchable), repairs.push("topics in Devanagari dropped");
    for (const e of x.exclude) if (!s.exclude.includes(e)) s.exclude = [...s.exclude, e], repairs.push(`exclude+${e}`);
    for (const t of x.topics) if (!s.topics.includes(t)) s.topics = [...s.topics, t], repairs.push(`topic+${t}`);
    if (ctx.capture && !s.captureId) s.captureId = ctx.capture.id;
    // A reel to be made needs what customers say and what they search for, not only other ads.
    let requestedTasks = proposed.requestedTasks;
    if (wantsMade(text) && DEFAULT_TASKS.some((k) => !requestedTasks.includes(k))) {
      requestedTasks = [...new Set([...requestedTasks, ...DEFAULT_TASKS])];
      repairs.push("tasks for a reel");
    }
    return { op: ResearchOp.parse({ ...proposed, scope: s, requestedTasks }), repairs };
  }
  if (proposed.operation === "revise_investigation") {
    const p = { ...proposed.scopePatch };
    let baseRevision = proposed.baseRevision;
    if (ctx.current && baseRevision !== ctx.current.revision) (baseRevision = ctx.current.revision), repairs.push(`baseRevision=${ctx.current.revision}`);
    if (x.priceMax !== undefined && p.priceMax !== x.priceMax) (p.priceMax = x.priceMax), repairs.push(`priceMax=${x.priceMax}`);
    if (x.priceMin !== undefined && p.priceMin !== x.priceMin) (p.priceMin = x.priceMin), repairs.push(`priceMin=${x.priceMin}`);
    if (x.brandOrigin && p.brandOrigin !== x.brandOrigin) (p.brandOrigin = x.brandOrigin), repairs.push(`brandOrigin=${x.brandOrigin}`);

    // topics the rules recognised must be present (a model phrase that contains the topic counts: "sticky feel complaints")
    const have = p.topics ?? ctx.current?.scope.topics ?? [];
    const missingTopics = x.topics.filter((t) => !have.some((m) => m.toLowerCase().includes(t.toLowerCase())));
    if (missingTopics.length) (p.topics = [...(p.topics ?? []), ...missingTopics]), repairs.push(`topic+${missingTopics.join(",")}`);

    // a reference the user named ("similar to Cadbury Diwali gifting") leads the angle, as the rules read it. The searches read only the
    // first topic, so a model's own wording of it ("... campaign") counts, but only at the front: it is moved there, never left behind
    // an older angle.
    if (x.reference) {
      const angle = p.topics ?? ctx.current?.scope.topics ?? [];
      const at = angle.findIndex((t) => t.toLowerCase().includes(x.reference!.toLowerCase()));
      if (at === -1) (p.topics = [x.reference, ...angle].slice(0, 8)), repairs.push(`reference=${x.reference}`);
      else if (at > 0) (p.topics = [angle[at]!, ...angle.slice(0, at), ...angle.slice(at + 1)]), repairs.push(`reference first=${angle[at]}`);
    }

    // exclusions only ever grow: a patch replaces the list, so merge with what is already excluded and what the rules heard
    if (p.exclude || x.exclude.length) {
      const merged = [...new Set([...(ctx.current?.scope.exclude ?? []), ...(p.exclude ?? []), ...x.exclude])];
      if (merged.length !== (p.exclude ?? []).length || merged.some((e) => !(p.exclude ?? []).includes(e))) repairs.push(`exclude=${merged.join(",")}`);
      p.exclude = merged;
    }

    // "preserve" is a promise about the user's own words: honoured only when they said to keep something
    const preserve = x.keepCue ? [...new Set([...proposed.preserve, ...x.preserve])] : [];
    if (preserve.length !== proposed.preserve.length || preserve.some((k) => !proposed.preserve.includes(k))) repairs.push(x.keepCue ? `preserve+${x.preserve.join(",")}` : "preserve dropped (no keep cue)");

    // tasks the rules found in the words must run unless explicitly kept
    const requestedTasks = [...new Set([...proposed.requestedTasks, ...x.tasks])].filter((k) => !preserve.includes(k));
    return { op: ResearchOp.parse({ ...proposed, baseRevision, scopePatch: p, preserve, requestedTasks }), repairs };
  }
  return { op: proposed, repairs };
}

/**
 * AI-native understanding: when a model is available it proposes the operation first and the rules verify it.
 * Without a model, or if it fails, errors, or returns something that is not a valid operation, the rules run alone.
 *
 * The rules keep authority over what they can decide deterministically:
 *  - conflicting constraints, restore, export and the weekly move (a model may not turn these into something else);
 *  - whether we are creating (no current investigation) or revising (one is open);
 *  - a concrete operation they already found beats a model "clarify" (clarifications are only taken from the
 *    model when the rules also cannot proceed, because its question is worded in the user's language).
 */
export async function compile(text: string, ctx: CompileContext = {}, model?: IntentModel): Promise<CompileResult> {
  const r = await compileUntidied(text, ctx, model);
  return { ...r, op: tidyOp(r.op) };
}

async function compileUntidied(text: string, ctx: CompileContext, model?: IntentModel): Promise<CompileResult> {
  const ruled = compileRules(text, ctx);
  const byRules: CompileResult = { op: ruled, source: "rules", repairs: [] };
  if (!model) return byRules;
  const cues = extract(text);
  if (ruled.operation === "clarify" && (ruled.reason === "conflicting_constraints" || (ctx.current && cues.restore !== undefined))) {
    return byRules;
  }
  try {
    // The capture is what "this" / "yeh" points at. Unless the user points at it, its title and text are not shown to the model:
    // a model that sees "Tired of the white cast?" will happily search for white cast when the user asked about something else.
    // The capture's id still travels (the scope links to it), only its content is withheld.
    const modelCtx: CompileContext = ctx.capture && !cues.refersToCapture ? { ...ctx, capture: { id: ctx.capture.id } } : ctx;
    const raw = await model.propose(text, modelCtx);
    const parsed = ResearchOp.safeParse(raw);
    if (!parsed.success) return byRules;
    const proposed = parsed.data;

    if (ruled.operation === "restore_revision" || ruled.operation === "export_investigation" || ruled.operation === "weekly_move") {
      if (proposed.operation === ruled.operation) {
        // same operation: the rules' arguments (target revision, format) are the verified ones
        return { op: ruled, source: "model+guard", repairs: JSON.stringify(proposed) === JSON.stringify(ruled) ? [] : [`${ruled.operation} arguments from rules`] };
      }
      return { op: ruled, source: "model+guard", repairs: [`operation=${ruled.operation}`] };
    }
    // A model may not invent a restore or the weekly move: both fire only when the rules heard the ask.
    if (proposed.operation === "restore_revision" || proposed.operation === "weekly_move") return byRules;
    const open = Boolean(ctx.current);
    if (!open && proposed.operation !== "create_investigation" && proposed.operation !== "clarify") return byRules;
    if (open && proposed.operation === "create_investigation") return byRules;
    if (proposed.operation === "clarify") return ruled.operation === "clarify" ? { op: proposed, source: "model", repairs: [] } : byRules;
    // "Find more like this ad" with nothing captured: a model may word the question, but not guess the ad and spend searches on it.
    if (ruled.operation === "clarify" && ruled.reason === "ambiguous_reference" && !ctx.capture) return byRules;

    const { op, repairs } = guardModelOp(text, proposed, ctx);
    return { op, source: repairs.length ? "model+guard" : "model", repairs };
  } catch {
    return byRules;
  }
}
