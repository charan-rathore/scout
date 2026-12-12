import type { InvestigationView } from "@scout/contracts";

/** What a spoken reply is worded in. */
export type SpokenLang = "hi-IN" | "en-IN";

type SpokenView = Pick<InvestigationView, "revision" | "evidence" | "run" | "investigation">;

const KIND_EN: Record<string, [string, string]> = {
  comparable_ads: ["comparable ad", "comparable ads"],
  consumer_discussions: ["customer post", "customer posts"],
  price_check: ["price listing", "price listings"],
  search_trends: ["rising search", "rising searches"],
};
const KIND_HI: Record<string, string> = {
  comparable_ads: "मिलते-जुलते विज्ञापन",
  consumer_discussions: "ग्राहकों की पोस्ट",
  price_check: "कीमत वाली लिस्टिंग",
  search_trends: "बढ़ती गूगल खोजें",
};

/**
 * Where this revision's own run stands, for anything said out loud. "pending", "stopped" and "failed" must never be worded
 * as a finished result. A revision with no run of its own (a restore, or a change that reused everything) is settled.
 */
type SpokenRunState = "settled" | "pending" | "stopped" | "failed";
function spokenRunState(view: Pick<SpokenView, "revision" | "run">): SpokenRunState {
  // A restore starts no run, and the view then still carries the previous revision's run. Only trust a run for THIS revision.
  if (view.run?.revisionNumber !== view.revision.number) return "settled";
  const status = view.run.status;
  if (status === "queued" || status === "running") return "pending";
  if (status === "cancelled") return "stopped";
  return status === "failed" ? "failed" : "settled";
}

/**
 * What Scout says out loud about a revision. Short on purpose: counts, what was reused, and, when the data is recorded,
 * an honest label. Only a finished run is called ready; a run that is still going, was stopped or failed says so, and
 * never claims that nothing was found.
 */
export function spokenSummary(view: SpokenView, lang: SpokenLang, opts: { replay: boolean }): string {
  const live = view.evidence.filter((e) => e.applicability !== "excluded");
  const counts = new Map<string, number>();
  for (const e of live) counts.set(e.taskKind, (counts.get(e.taskKind) ?? 0) + 1);
  const kinds = ["comparable_ads", "consumer_discussions", "price_check", "search_trends"].filter((k) => (counts.get(k) ?? 0) > 0);
  const rev = view.revision.number;
  const state = spokenRunState(view);
  const ranHere = view.run?.revisionNumber === rev;
  const stats = ranHere ? view.run?.stats : undefined;
  const partial = ranHere && view.run?.status === "partial";
  const noRun = rev > 1 && !ranHere;
  // The first answer is just "the research"; revision numbers only mean something once the owner has changed it.
  const first = rev === 1;

  if (lang === "hi-IN") {
    const name = first ? "रिसर्च" : `संशोधन ${rev}`;
    const parts = kinds.map((k) => `${counts.get(k)} ${KIND_HI[k]}`);
    const label = opts.replay ? "ये रिकॉर्ड किया हुआ सैंपल डेटा है, लाइव खोज नहीं।" : "";
    if (state === "pending") return [`${name} पर काम अभी चल रहा है। खोज अभी पूरी नहीं हुई।`, label].filter(Boolean).join(" ");
    if (state === "stopped") return [`${name} पूरा होने से पहले रोक दिया गया।`, label].filter(Boolean).join(" ");
    if (state === "failed") return [`${name} पूरा नहीं हो सका।`, parts.length ? `अब तक ${parts.join(", ")} मिले।` : "", label].filter(Boolean).join(" ");
    const found = parts.length ? `${parts.join(", ")} मिले।` : "इस खोज से कुछ मेल खाता नहीं मिला। आप क्या बेचते हैं, वो बताकर फिर से पूछिए।";
    const reuse = noRun ? "कोई नई खोज नहीं करनी पड़ी, पहले का काम वही रखा।" : rev > 1 && stats ? (stats.externalCalls === 0 ? "कोई नई खोज नहीं करनी पड़ी, पहले का काम वही रखा।" : `${stats.externalCalls} नई खोज हुई, बाकी पहले से मौजूद था।`) : "";
    const miss = partial ? "कुछ हिस्से पूरे नहीं हो सके।" : "";
    return [first ? "रिसर्च तैयार है।" : `संशोधन ${rev} तैयार।`, found, reuse, miss, label].filter(Boolean).join(" ");
  }

  const parts = kinds.map((k) => {
    const n = counts.get(k) ?? 0;
    const [one, many] = KIND_EN[k] ?? [k, k];
    return `${n} ${n === 1 ? one : many}`;
  });
  const label = opts.replay ? "This is recorded sample data, not a live search." : "";
  if (state === "pending") return [`I'm still working on ${first ? "the research" : `revision ${rev}`}. The search has not finished yet.`, label].filter(Boolean).join(" ");
  if (state === "stopped") return [`${first ? "The research" : `Revision ${rev}`} was stopped before it finished.`, label].filter(Boolean).join(" ");
  if (state === "failed") return [`${first ? "The research" : `Revision ${rev}`} could not finish.`, parts.length ? `So far I have ${parts.join(", ")}.` : "", label].filter(Boolean).join(" ");
  const found = parts.length ? `Found ${parts.join(", ")}.` : "Nothing matched this search. Ask again and name what you sell.";
  const reuse = noRun ? "No new searches needed; I kept your earlier work." : rev > 1 && stats ? (stats.externalCalls === 0 ? "No new searches needed; I kept your earlier work." : `${stats.externalCalls} new ${stats.externalCalls === 1 ? "search" : "searches"}, the rest was reused.`) : "";
  const miss = partial ? "Some parts could not finish." : "";
  return [first ? "Your research is ready." : `Revision ${rev} is ready.`, found, reuse, miss, label].filter(Boolean).join(" ");
}

/**
 * The strongest pattern, in the spoken language, or nothing while this revision's own run is unfinished, stopped or failed:
 * a pattern counted over incomplete evidence must not be read out as the finding.
 */
export function spokenFinding(view: Pick<InvestigationView, "revision" | "run" | "insights">, lang: SpokenLang): string | undefined {
  const top = view.insights[0]?.text;
  return top && spokenRunState(view) === "settled" ? spokenInsight(top, lang) : undefined;
}

/**
 * What to do next, said after a voice research has landed on the research page: the storyboard button. Silent while the
 * run is unfinished, stopped or failed. With nothing found the storyboard can still be written from the shop's profile.
 */
export function spokenNextStep(view: Pick<SpokenView, "revision" | "run" | "evidence">, lang: SpokenLang): string | undefined {
  if (spokenRunState(view) !== "settled") return undefined;
  const found = view.evidence.some((e) => e.applicability !== "excluded");
  if (lang === "hi-IN") return found ? "स्टोरीबोर्ड बनाना हो तो स्क्रीन पर Create storyboard दबाइए।" : "या फिर अपनी दुकान की जानकारी से ही स्टोरीबोर्ड बनवा लीजिए, Create storyboard दबाकर।";
  return found ? "When you're ready, tap Create storyboard." : "Or tap Create storyboard to write one from your shop profile.";
}

/** Short spoken acknowledgements for operations that don't produce new research. */
export function spokenAck(kind: "export" | "restore", lang: SpokenLang): string {
  if (lang === "hi-IN") return kind === "export" ? "ब्रीफ तैयार है। स्क्रीन के दाईं ओर देखिए।" : "पुराना संशोधन वापस आ गया। कोई नई खोज नहीं करनी पड़ी।";
  return kind === "export" ? "The brief is ready. It's open on the right." : "Brought that version back. No new searches were needed.";
}

/**
 * The reply for a phone call: the summary plus the strongest pattern, because on a call the caller cannot glance at the cards.
 * Never reads links; says out loud when the data is a recording. The pattern is left out until the run has settled.
 */
export function phoneReply(view: SpokenView & Pick<InvestigationView, "insights">, lang: SpokenLang, opts: { replay: boolean }): string {
  const top = spokenFinding(view, lang);
  const lead = spokenSummary(view, lang, opts);
  return top ? `${lead} ${lang === "hi-IN" ? "सबसे अहम बात:" : "The main thing:"} ${top}` : lead;
}

/**
 * Insights are written in English by the deterministic synthesis. On a Hindi call, speak the known patterns in Hindi;
 * anything else is left as written rather than risk a wrong paraphrase.
 */
export function spokenInsight(text: string, lang: SpokenLang): string {
  if (lang !== "hi-IN") return text;
  let m = text.match(/^(\d+) of (\d+) customer posts mention "(.+)"\.$/);
  if (m) return `${m[2]} ग्राहक पोस्ट में से ${m[1]} में "${m[3]}" का ज़िक्र है।`;
  m = text.match(/^(\d+) of (\d+) comparable ads address "(.+)" in their copy\.$/);
  if (m) return `${m[2]} विज्ञापनों में से ${m[1]} अपने टेक्स्ट में "${m[3]}" की बात करते हैं।`;
  m = text.match(/^(\d+) comparable ads? (?:have|has) a verified price (under|at or below) ₹([\d,]+)\.$/);
  if (m) return `${m[1]} विज्ञापनों की जुड़ी लिस्टिंग की कीमत ₹${m[3]} ${m[2] === "under" ? "से कम" : "या उससे कम"} है।`;
  return text;
}
