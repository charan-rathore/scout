import { ownerOffer } from "@scout/onboarding";

const money = /₹|\b(?:rs\.?|inr|rupees?|rupaye)\b|रुपये|रुपए/iu;
const commitment = /\b(?:until|through|weekend|today only|free delivery|guaranteed|tak)\b|तक|गारंटी|मुफ्त डिलीवरी/iu;

/** A source from research cannot override the owner's terms. For a complete offer
 * keep the whole clause together, including its unit and expiry, in either language. */
export function respectsTerms(lines: string[], idea: string, told: string[], avoid: string[]) {
  const offer = ownerOffer(idea);
  const prices = told.filter(t => /: ₹\d+ per /u.test(t));
  const literal = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const noDiscount = avoid.some(t => /discount\s*(?:nahi|mat|na)|no discount|डिस्काउंट\s*नहीं/iu.test(t));
  let kept = false;
  for (const line of lines) {
    if (noDiscount && /%|\bdiscount\b|छूट|डिस्काउंट/iu.test(line)) return false;
    let rest = line;
    if (offer) {
      if (line.includes(offer.said)) kept = true;
      rest = line.replaceAll(offer.said, "");
      if (/\p{N}/u.test(rest) || money.test(rest) || commitment.test(rest)) return false;
    } else if (prices.length && money.test(line)) {
      for (const price of prices) {
        const [item, terms] = price.split(": ₹");
        if (!item || !terms) continue;
        const pair = new RegExp(`(?<![\\p{L}\\p{M}])${literal(item)}:? ₹${literal(terms)}(?![\\p{L}\\p{M}\\p{N}])`, "giu");
        rest = rest.replace(pair, "");
      }
      if (money.test(rest)) return false;
    }
  }
  return !offer || kept;
}
