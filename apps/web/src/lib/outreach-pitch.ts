import type { Pitch, SalesAnswers } from "@scout/contracts";

/** The approved answers as Scout will use them: trimmed, half-written questions dropped, undefined when nothing is left. */
export function cleanAnswers(a?: SalesAnswers): SalesAnswers | undefined {
  if (!a) return undefined;
  const out: SalesAnswers = {
    prices: a.prices?.trim() || undefined,
    terms: a.terms?.trim() || undefined,
    faqs: a.faqs.map((f) => ({ question: f.question.trim(), answer: f.answer.trim() })).filter((f) => f.question.length >= 3 && f.answer),
  };
  return out.prices || out.terms || out.faqs.length ? out : undefined;
}

/**
 * The pitch exactly as Scout will say it: trimmed, or undefined while a required part is missing.
 * Preserves `{ faqs: [] }` when `p.answers` was present so clearing pre-filled answers sends "none" instead of falling back to the profile.
 */
export function cleanPitch(p: Pitch): Pitch | undefined {
  const answers = p.answers ? (cleanAnswers(p.answers) ?? { faqs: [] }) : undefined;
  const out: Pitch = { callerBusiness: p.callerBusiness.trim(), about: p.about?.trim() || undefined, offer: p.offer.trim(), nextStep: p.nextStep.trim(), language: p.language, ...(answers ? { answers } : {}) };
  return out.callerBusiness && out.offer.length >= 3 && out.nextStep.length >= 3 ? out : undefined;
}
