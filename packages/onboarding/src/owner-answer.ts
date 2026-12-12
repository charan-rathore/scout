import { WeeklyMove } from "@scout/contracts";

// A product field, not an instruction interpreter. Never promote a negative clause or a stock-out.
const reject = /\b(no|not|never|this|that|one|actually|none|nothing|want|would|please|change|wrong|cancel|sold|available|unavailable|less|too|cost|expensive|do|it|don't|cannot|can't|avoid|stop|skip|without|out of stock|khatam|khatm|nahi|nahin|mat|price|discount|free|best|guaranteed|customers?|evening|morning|instead|promote|left|stock|today|more|yes|okay|thanks|unsure|maybe)\b|नहीं|मत\s|खत्म|ख़त्म|शाम|ग्राहक|कीमत|मुफ्त|₹|[%?]/iu;
const negative = /\b(no|not|don't|avoid|skip|nahi|nahin|mat|sold out|out of stock)\b|नहीं|मत\s/u;

export function ownerProduct(input: string): string | null {
  const said = input.trim().normalize("NFC").replace(/’/g, "'").replace(/\s+/g, " ");
  if (!said || said.length > 300 || /[?₹%]|\d/u.test(said)) return null;
  // Dictation can omit the stop between the veto and the replacement.
  const clauses = said.replace(/\s+(?=I have (?:more|extra) )/i, ". ");
  const parts = clauses.split(/[,.;!।]+\s*|\s+(?:but|lekin|instead of|लेकिन)\s+/iu).filter(Boolean);
  const first = parts[0] ?? "";
  // Only an explicit replacement may follow a rejection. A later veto invalidates the whole turn.
  const veto = negative.test(first.toLowerCase());
  if (!veto && parts.slice(1).some(p => reject.test(p) || negative.test(p.toLowerCase()))) return null;
  if (veto && parts.length !== 2) return null;
  const choice = veto ? parts[1]! : first;
  const item = choice.replace(/^(?:hamare yahan|humare yahan|yahan|sabse zyada|sabse jyada|most(?:ly)?|we sell|log|promote|sell|use|I have(?: more| extra)?|mere paas|मेरे पास)\s+/iu, "")
    .replace(/\s+(?:left today|instead|(?:zyada )?bach[ai] hai|(?:ज़्यादा |ज्यादा )?बच[ाी] है|promote karo|प्रमोट करो)$/iu, "")
    .trim();
  if (reject.test(item) || /\binstead of\b/i.test(said)) return null;
  const product = item.split(/\s+(?:aur|and|और)\s+/iu)[0]!.trim();
  if (product.length > 72 || product.split(" ").length > 6 || !/^[\p{L}\p{M} '-]+$/u.test(product)) return null;
  if ((product.match(/\p{L}/gu) ?? []).length < 3) return null;
  return product;
}

/** Only the choice changes. Review evidence stays on the original report, never as proof of the new item. */
export function withOwnerAnswer(move: WeeklyMove, ownerSays: string): WeeklyMove {
  const item = ownerProduct(ownerSays);
  if (!item) return move;
  return WeeklyMove.parse({
    ...move,
    promote: { what: item, hook: item, basis: "ask_owner" },
    reasons: [{ kind: "customers", text: `You said: "${ownerSays.trim()}"`, spoken: `Aapne chuna: ${item}.`, evidence: [] }],
    alternatives: [],
    confidence: "fair",
    confidenceWhy: "You chose this product. The reviews have not verified demand for it.",
    askOwner: undefined,
    spoken: `Aapne ${item} chuna. Iski ek photo ke saath aaj ki availability batayein.`,
  });
}
