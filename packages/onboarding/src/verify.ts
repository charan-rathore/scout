/** Is a quote really in the retrieved text? A model may summarise reviews, but it may not put words in a customer's mouth. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const MIN_FRAGMENT = 12;

/**
 * Index of the first corpus entry containing the quote, or -1. Comparison ignores case, punctuation, emoji and spacing.
 * A quote with an ellipsis ("great food ... slow service") must have every fragment present, in order.
 * A fragment under 12 characters proves nothing, so a quote made only of those never matches.
 */
export function quoteIndex(quote: string, corpus: readonly string[]): number {
  const fragments = quote.split(/…|\.{3}/).map(norm).filter((f) => f.length > 0);
  if (!fragments.length || fragments.every((f) => f.length < MIN_FRAGMENT)) return -1;
  const hay = corpus.map(norm);
  return hay.findIndex((text) => {
    let from = 0;
    for (const f of fragments) {
      const at = text.indexOf(f, from);
      if (at < 0) return false;
      from = at + f.length;
    }
    return true;
  });
}
