/**
 * What Scout still does not know about the business, and the one question worth asking next.
 *
 * The onboarding call asks four fixed questions whatever the owner has already said. That is a questionnaire, and it
 * spends the owner's patience on things Scout could have inferred or does not need. This module replaces the fixed list
 * with a decision: of everything Scout could still ask, which single answer would most change what it promotes, and is
 * that question worth the owner's time at all?
 *
 * Three areas, taken from the owner's own framing of the product: money (what comes in and goes out), customers (who
 * buys, how often, for what) and market (who else sells it nearby and at what price). Each area is a small set of slots.
 * A slot is filled by the owner's profile, by something they said, or by an answer to a question Scout asked. An area is
 * covered when enough of its slots are filled for a marketing decision to be defensible.
 *
 * Two rules keep this from becoming a questionnaire again:
 *   - a question is only offered when its answer could change the decision, which is why every slot carries a weight
 *     and why an area with one heavy slot filled is not re-asked about its light ones;
 *   - an owner who waves a question off is taken at their word: one decline skips that slot for the rest of the
 *     conversation, two declines in the same area drop the area, and three declines anywhere end the questions and move
 *     straight to enrichment with what Scout already has.
 *
 * Pure and deterministic: no network, no clock, no model. The caller supplies the profile, the facts the owner stated,
 * what was already asked and what was declined, so every rule here is a test.
 */

export type Fundamental = "money" | "customers" | "market";

export const FUNDAMENTALS: readonly Fundamental[] = ["money", "customers", "market"];

export type SlotId =
  | "money.what-sells"
  | "money.margin"
  | "money.promo-spend"
  | "customers.who-buys"
  | "customers.repeat"
  | "customers.unmet-ask"
  | "market.rivals"
  | "market.rival-price"
  | "market.local-demand";

export interface Slot {
  readonly id: SlotId;
  readonly area: Fundamental;
  /** How much the answer would change what Scout promotes, 1 (polish) to 3 (changes the whole reel). */
  readonly weight: 1 | 2 | 3;
  /** The question as Scout would say it, in the owner's own mix of Hindi and English. */
  readonly ask: string;
  /** The same question in one plain English line, for the transcript and for anyone reading the run log. */
  readonly gloss: string;
  /** True when the owner can answer it in one line, which is all a busy owner at the counter will give. */
  readonly oneLine: boolean;
}

/**
 * The slots, in the order they matter. Weights are judgement, written down so they can be argued with: a margin changes
 * whether a product is worth promoting at all, a rival's price changes the offer, a promo-spend figure mostly changes
 * the budget line.
 */
export const SLOTS: readonly Slot[] = [
  {
    id: "money.margin",
    area: "money",
    weight: 3,
    ask: "Is item par aapko kitna bachta hai, mota-moti?",
    gloss: "Roughly what do you keep on this item, after cost?",
    oneLine: true,
  },
  {
    id: "customers.who-buys",
    area: "customers",
    weight: 3,
    ask: "Yeh zyada log ghar ke liye lete hain ya gifting ke liye?",
    gloss: "Do people mostly buy this for themselves or for gifting?",
    oneLine: true,
  },
  {
    id: "money.what-sells",
    area: "money",
    weight: 2,
    ask: "Sabse zyada kya bikta hai, aur kitne mein?",
    gloss: "What sells the most, and at what price?",
    oneLine: true,
  },
  {
    id: "market.rival-price",
    area: "market",
    weight: 3,
    ask: "Paas mein wahi cheez kis rate par milti hai?",
    gloss: "What does the same thing cost at the shop nearby?",
    oneLine: true,
  },
  {
    id: "customers.repeat",
    area: "customers",
    weight: 2,
    ask: "Purane customer kitne hain, naye kitne?",
    gloss: "How much of your business is regulars versus new customers?",
    oneLine: true,
  },
  {
    id: "market.rivals",
    area: "market",
    weight: 2,
    ask: "Aas-paas aapko kaun takkar deta hai?",
    gloss: "Who nearby competes with you?",
    oneLine: true,
  },
  {
    id: "customers.unmet-ask",
    area: "customers",
    weight: 2,
    ask: "Log kya maangte hain jo aapke paas nahi hota?",
    gloss: "What do customers ask for that you don't stock?",
    oneLine: true,
  },
  {
    id: "money.promo-spend",
    area: "money",
    weight: 1,
    ask: "Promotion par abhi mahine ka kitna jaata hai?",
    gloss: "What do you spend on promotion in a month now?",
    oneLine: true,
  },
  {
    id: "market.local-demand",
    area: "market",
    weight: 2,
    ask: "Is waqt aas-paas log kis cheez ke peeche hain?",
    gloss: "What are people nearby asking for at the moment?",
    oneLine: true,
  },
];

/** What the caller knows. Only the fields the rules below read; nothing here is optional-by-accident. */
export interface FundamentalsInput {
  /** The shop's profile, as built from its listing and the owner's corrections. */
  readonly profile: {
    readonly offerings?: readonly string[];
    readonly priceRange?: { readonly min?: number; readonly max?: number };
    readonly audience?: string;
    readonly competitors?: readonly string[];
    readonly market?: string;
  };
  /** What the owner said, in their own words, with the kind shop memory filed it under. */
  readonly facts: readonly { readonly kind: string; readonly text: string }[];
  /** Questions already put to the owner, in the order they were asked. */
  readonly asked: readonly { readonly id: SlotId }[];
  /** Slots the owner waved off. A declined slot is never asked again. */
  readonly declined: readonly SlotId[];
  /** Ceiling on questions in one conversation. The owner's patience, not Scout's curiosity, sets this. */
  readonly maxQuestions?: number;
}

export type CoverageState = "known" | "thin" | "unknown";

export interface AreaCoverage {
  readonly area: Fundamental;
  readonly state: CoverageState;
  /** Filled slots over slots that could be filled, as a fraction. */
  readonly filled: number;
  readonly total: number;
  /** Which slots are filled and how, so the brief and the run log can say why. */
  readonly because: readonly string[];
}

export interface NextQuestion {
  readonly slot: Slot;
  readonly because: string;
}

export interface EnrichDecision {
  readonly enrich: boolean;
  readonly because: string;
}

/** A slot is answered when the profile already carries it, or the owner said something that lands on it. */
function slotFilled(slot: Slot, input: FundamentalsInput): string | undefined {
  const { profile, facts } = input;
  const said = (kind: string) => facts.some((f) => f.kind === kind && f.text.trim().length >= 2);
  switch (slot.id) {
    case "money.what-sells":
      if (profile.offerings?.length && profile.priceRange) return "the profile has what the shop sells and its price range";
      if (said("price")) return "the owner said a price";
      return undefined;
    case "money.margin":
      return said("price") && /margin|bachta|cost|lagat|kharch/i.test(facts.map((f) => f.text).join(" "))
        ? "the owner said what they keep on an item"
        : undefined;
    case "money.promo-spend":
      return said("plan") || said("note") ? "the owner said what they spend or plan to" : undefined;
    case "customers.who-buys":
      if (profile.audience?.trim()) return "the profile says who buys";
      return said("customer") ? "the owner described who buys" : undefined;
    case "customers.repeat":
      return said("result") || said("customer") ? "the owner described their customers" : undefined;
    case "customers.unmet-ask":
      return said("customer") && /maang|ask|nahi|out of stock|khatam/i.test(facts.map((f) => f.text).join(" "))
        ? "the owner said what customers ask for and do not get"
        : undefined;
    case "market.rivals":
      if (profile.competitors?.length) return "the profile names rivals from the listing";
      return said("note") && /competitor|rival|saamne|paas mein|takkar/i.test(facts.map((f) => f.text).join(" "))
        ? "the owner named a rival"
        : undefined;
    case "market.rival-price":
      return said("price") && /unke|wahan|paas mein|rival|competitor/i.test(facts.map((f) => f.text).join(" "))
        ? "the owner said what a rival charges"
        : undefined;
    case "market.local-demand":
      return said("plan") || (said("note") && /log|demand|mangal|festival|tyohar/i.test(facts.map((f) => f.text).join(" ")))
        ? "the owner said what people nearby want"
        : undefined;
    default:
      return undefined;
  }
}

const THRESHOLD = 0.5;

/** Where each area stands, with the reason for every filled slot. */
export function coverage(input: FundamentalsInput): AreaCoverage[] {
  return FUNDAMENTALS.map((area) => {
    const slots = SLOTS.filter((s) => s.area === area);
    const because: string[] = [];
    let filled = 0;
    for (const slot of slots) {
      const why = slotFilled(slot, input);
      if (why) {
        filled += 1;
        because.push(`${slot.id}: ${why}`);
      }
    }
    const ratio = slots.length ? filled / slots.length : 0;
    const heavy = slots.some((s) => s.weight === 3 && slotFilled(s, input));
    const state: CoverageState = ratio >= THRESHOLD && heavy ? "known" : filled > 0 ? "thin" : "unknown";
    return { area, state, filled, total: slots.length, because };
  });
}

/** How many times the owner has waved off an area. Two ends that area; the owner has said enough. */
function declinesIn(area: Fundamental, input: FundamentalsInput): number {
  return input.declined.filter((id) => SLOTS.find((s) => s.id === id)?.area === area).length;
}

/**
 * The one question worth asking next, or nothing when Scout should stop asking and go and find out for itself.
 *
 * Order: the least-covered area first, then the heaviest slot in it that is not filled, not asked and not declined. A
 * tie goes to the heavier slot, then to the slot earlier in `SLOTS`, so the same state always produces the same
 * question and a test can pin it.
 */
export function nextQuestion(input: FundamentalsInput): NextQuestion | null {
  const asked = new Set(input.asked.map((a) => a.id));
  const declined = new Set(input.declined);
  const maxQuestions = input.maxQuestions ?? 6;
  if (input.asked.length >= maxQuestions) return null;
  if (input.declined.length >= 3) return null;

  const areas = coverage(input).filter((c) => declinesIn(c.area, input) < 2);
  const open = areas.filter((c) => c.state !== "known");
  if (!open.length) return null;

  const [least] = [...open].sort((a, b) => a.filled / a.total - b.filled / b.total || FUNDAMENTALS.indexOf(a.area) - FUNDAMENTALS.indexOf(b.area));
  const candidates = SLOTS.filter(
    (s) => s.area === least!.area && !asked.has(s.id) && !declined.has(s.id) && !slotFilled(s, input),
  );
  if (!candidates.length) return null;
  const [slot] = [...candidates].sort((a, b) => b.weight - a.weight || SLOTS.indexOf(a) - SLOTS.indexOf(b));
  return { slot: slot!, because: `${least!.area} is the thinnest area (${least!.filled}/${least!.total} filled) and ${slot!.id} is its heaviest open question` };
}

/**
 * Whether to stop asking and run the enrichment now. True when the areas are covered enough to promote something, when
 * the owner has spent their patience (three declines or the question ceiling), and false when one more answer would
 * still change the decision.
 */
export function shouldEnrich(input: FundamentalsInput): EnrichDecision {
  const areas = coverage(input);
  const covered = areas.every((a) => a.state === "known" || declinesIn(a.area, input) >= 2);
  if (covered) return { enrich: true, because: "every area is either covered or the owner has passed on it" };
  if (input.declined.length >= 3) return { enrich: true, because: "the owner has waved off three questions: take what they gave and go and find the rest" };
  if (input.asked.length >= (input.maxQuestions ?? 6)) return { enrich: true, because: "the question ceiling is spent; more asking costs more than it is worth" };
  const next = nextQuestion(input);
  if (!next) return { enrich: true, because: "no question left whose answer would change the decision" };
  return { enrich: false, because: `one more answer still matters: ${next.slot.id}` };
}
