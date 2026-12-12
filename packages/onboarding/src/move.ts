import { randomUUID } from "node:crypto";
import { WeeklyMove, type MoveEvidence, type MoveReason, type Occasion, type StreetPhrase, type StreetReport, type Vertical } from "@scout/contracts";
import { peerBenchmark } from "./local-peers.js";
import { upcomingOccasions, verticalOf, type OccasionDef } from "./occasions.js";

/**
 * This week's move: what one shop should promote now, and why. Fixed rules over a StreetReport and the occasion calendar, so
 * every reason points at a review, a listing or a dated occasion. When the evidence is thin the move says so and asks the owner,
 * rather than inventing a product.
 *
 * Rules, in order:
 *  1. The hook is the customers' strongest praise phrase (2+ reviews). Their words beat ours.
 *  2. An occasion within 21 days that this kind of shop sells for sets the timing; a phrase that matches the occasion wins.
 *  3. The peer sample gives context, not proof of spend or cheap reach.
 *  4. A repeated complaint is never the hook, and is named as something to fix first.
 *  5. Too little evidence ("thin"): no phrase and no occasion. Scout asks the owner what sells most instead of deciding.
 */

export interface WeeklyMoveOptions {
  report: StreetReport;
  /** YYYY-MM-DD in India. */
  today: string;
  /** Overrides the vertical read from the Maps category. */
  vertical?: Vertical;
  now?: () => Date;
}

const STRONG_REVIEWS = 3;
const PLURAL: Record<Vertical, string> = { bakery: "bakeries", mithai: "sweet shops", cafe: "cafés", restaurant: "restaurants", salon: "salons", boutique: "boutiques", other: "shops" };
const HORIZON_DAYS = 21;

const reviewEvidence = (p: StreetPhrase, report: StreetReport): MoveEvidence => ({
  label: `Review: "${p.example.length > 90 ? `${p.example.slice(0, 89).trimEnd()}…` : p.example}"`,
  ...(report.shop.mapsUrl ? { url: report.shop.mapsUrl } : {}),
});

/** How many of an occasion's keywords a phrase contains ("til laddoo" hits Sankranti twice, Lohri once). */
const occasionHits = (phrase: string, o: OccasionDef) => (o.keywords ?? []).filter((k) => phrase.includes(k) || k.includes(phrase)).length;

const whenSpoken = (days: number) => (days === 0 ? "aaj" : days === 1 ? "kal" : `${days} din mein`);
const whenText = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`);

const NOT_A_PRODUCT = /\b(service|services|staff|owner|owners|uncle|aunty|bhaiya|behaviou?r|ambien[ct]e|atmosphere|parking|location|place|shop|store|outlet|experience|team|management|manager|price|prices|pricing|value|clean|cleanliness|hygiene|hygienic|quality|quantity|packing|packaging|delivery|time|wait|waiting|queue|crowd|people|family|friendly|helpful|polite|rude|good|nice|best|great|awesome|amazing|excellent|tasty|delicious|super|worth|must|visit|recommend(ed)?|very|really|too|much|money|quick|fast|for|and|the|with)\b/gi;
/** A phrase names a product when at least one of its words is not about service, staff, place, price or plain praise. */
export function isProductPhrase(phrase: string): boolean {
  const words = phrase.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  if (!words.length) return false;
  const left = words.filter((w) => !w.match(NOT_A_PRODUCT) && w.length > 2);
  // a leftover word that is likely a person's name next to a service word ("service vikas") is still not a product
  if (words.some((w) => /^(service|staff|owner|behaviou?r|management)$/.test(w))) return false;
  return left.length > 0;
}

export function buildWeeklyMove(o: WeeklyMoveOptions): WeeklyMove {
  const { report } = o;
  const vertical = o.vertical ?? verticalOf(report.shop.category);
  const occasions = upcomingOccasions(vertical, o.today, HORIZON_DAYS);
  // Only something a customer can buy is worth a reel: praise for the service, the staff or the place ("service vikas",
  // "nice staff", "good ambience") is real, but it is not a product to promote this week.
  const praise = report.phrases.filter((p) => (p.tone === "praise" || (p.tone === "neutral" && (p.meanRating ?? 0) >= 3.5)) && isProductPhrase(p.phrase));
  const complaints = report.phrases.filter((p) => p.tone === "complaint");
  const complaint = complaints[0];
  const occasionConflictsWithComplaint = (occ: OccasionDef) => {
    const sells = occ.sells[vertical]?.toLowerCase() ?? "";
    if (!sells) return false;
    return complaints.some((c) => {
      const cp = c.phrase.toLowerCase().trim();
      if (!cp) return false;
      if (sells.includes(cp) || cp.includes(sells)) return true;
      const stop = new Set(["and", "for", "the", "with"]);
      const sellsWords = new Set(sells.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !stop.has(w)));
      const cpWords = cp.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !stop.has(w));
      return cpWords.length > 0 && cpWords.every((w) => sellsWords.has(w));
    });
  };

  // Candidates: each praise phrase, scored by how many reviews use it, with a bonus when it fits the next occasion.
  type Candidate = { phrase: StreetPhrase; order: number; score: number; occasion?: OccasionDef & { daysAway: number } };
  const candidates: Candidate[] = praise
    .map((phrase, order) => {
      // The occasion the phrase fits best; at a tie, the nearest (occasions are nearest first).
      const occ = occasions
        .map((oc) => ({ oc, hits: occasionHits(phrase.phrase, oc) }))
        .filter((x) => x.hits > 0)
        .sort((a, b) => b.hits - a.hits)[0]?.oc;
      return { phrase, order, score: phrase.reviews * 2 + (occ ? 3 : 0), ...(occ ? { occasion: occ } : {}) };
    })
    // At equal score keep the report's order, which already prefers a pair of words ("filter coffee") to one ("chai").
    .sort((a, b) => b.score - a.score || a.order - b.order);

  const top = candidates[0];
  const fallbackOccasion = !top ? occasions.find((oc) => !occasionConflictsWithComplaint(oc)) : undefined;
  const occasion = top?.occasion ?? fallbackOccasion ?? occasions[0];
  const occasionOut: Occasion | undefined = occasion
    ? {
        name: occasion.name,
        date: occasion.date,
        daysAway: occasion.daysAway,
        sells: occasion.sells[vertical]!,
        ...(occasion.caveat ? { caveat: occasion.caveat } : {}),
        source: occasion.source,
      }
    : undefined;

  const reasons: MoveReason[] = [];
  let promote: WeeklyMove["promote"];
  if (top) {
    promote = {
      // "fresh rusk for Lohri" only when the customers' phrase fits the occasion; otherwise the occasion is timing, not the product.
      what: top.occasion ? `${top.phrase.phrase} for ${top.occasion.name}` : top.phrase.phrase,
      hook: top.phrase.phrase,
      basis: "customer_phrase",
    };
    reasons.push({
      kind: "customers",
      text: `${top.phrase.reviews} of ${report.reviewsRead} recent reviews mention "${top.phrase.phrase}". Customers already sell it for you.`,
      spoken: `${report.reviewsRead} reviews mein se ${top.phrase.reviews} mein log "${top.phrase.phrase}" ki taareef karte hain.`,
      evidence: [reviewEvidence(top.phrase, report)],
    });
  } else if (fallbackOccasion) {
    promote = { what: `${fallbackOccasion.sells[vertical]} for ${fallbackOccasion.name}`, hook: fallbackOccasion.sells[vertical]!, basis: "occasion" };
  } else {
    promote = { what: "your best seller", hook: "", basis: "ask_owner" };
  }

  if (occasion) {
    reasons.push({
      kind: "occasion",
      text: `${occasion.name} is ${whenText(occasion.daysAway)} (${occasion.date}); ${PLURAL[vertical]} usually push ${occasion.sells[vertical]}.${occasion.caveat ? ` ${occasion.caveat}` : ""}`,
      spoken: `${occasion.name} ${whenSpoken(occasion.daysAway)} hai.`,
      evidence: [{ label: `${occasion.name}: ${occasion.date}`, url: occasion.source }],
    });
  }

  // Reuse the scoped facts from the report; do not infer advertising economics.
  const adFinding = report.findings.find(f => f.kind === "ads");
  if (adFinding) reasons.push({ kind: "street", text: adFinding.text, spoken: adFinding.spoken, evidence: adFinding.evidence });
  const reviewFinding = report.findings.find(f => f.kind === "reviews");
  const benchmark = peerBenchmark(report.rivals);
  const behind = report.shop.rating !== undefined && benchmark.reviewMedian !== undefined && report.shop.rating.count < benchmark.reviewMedian;
  if (reviewFinding && reasons.length < 4) {
    reasons.push({
      kind: "reviews",
      text: reviewFinding.text + (behind ? " Check whether customers can find and trust your listing." : " Keep listing information current."),
      spoken: reviewFinding.spoken,
      evidence: reviewFinding.evidence,
    });
  }

  const avoid = complaint
    ? {
        text: `${complaint.reviews} reviews complain about "${complaint.phrase}" (average ${complaint.meanRating?.toFixed(1)} stars). Fix it before paying for reach.`,
        spoken: `"${complaint.phrase}" ki shikayat ${complaint.reviews} reviews mein hai. Reel mein uski baat nahi karenge.`,
        evidence: [reviewEvidence(complaint, report)],
      }
    : undefined;

  const strongPhrase = Boolean(top && top.phrase.reviews >= STRONG_REVIEWS);
  const blockedByComplaint = !top && !fallbackOccasion && Boolean(occasion);
  const confidence: WeeklyMove["confidence"] =
    top && occasion && (strongPhrase || top.occasion) ? "strong" : top || fallbackOccasion ? "fair" : "thin";
  const confidenceWhy =
    confidence === "strong"
      ? "Customers' own words and a dated occasion point the same way."
      : confidence === "fair"
        ? top
          ? `Based on ${top.phrase.reviews} reviews${occasion ? "" : " and no occasion in the next three weeks"}; worth a quick check with the owner.`
          : "No phrase repeats in the reviews, so the timing comes from the calendar alone."
        : blockedByComplaint
          ? `Customers complained about what usually sells for ${occasion!.name}, and no praised product stands out; Scout should ask the owner for an alternative.`
          : "Too few reviews with a repeated phrase and no occasion soon: Scout should ask, not decide.";
  const askOwner =
    blockedByComplaint
      ? `"${complaint!.phrase}" ki shikayat hai, isliye ${occasion!.name} ke liye aap iske alawa kya khaas promote karna chahenge?`
      : confidence === "thin"
        ? "Aapki dukaan mein sabse zyada kya bikta hai, aur log kis cheez ke liye wapas aate hain?"
        : promote.basis === "occasion"
          ? `${occasion!.name} ke liye aap kya khaas banate ho?`
          : undefined;

  const alternatives = candidates.slice(1, 3).map((c) => {
    const tieNote = !c.occasion && top?.occasion ? `not tied to ${top.occasion.name}` : undefined;
    let whyNot: string;
    if (c.phrase.reviews < top!.phrase.reviews) {
      whyNot = `Mentioned in ${c.phrase.reviews} reviews, fewer than "${top!.phrase.phrase}"${tieNote ? `, and ${tieNote}` : ""}.`;
    } else if (c.phrase.reviews === top!.phrase.reviews) {
      whyNot = `Mentioned in ${c.phrase.reviews} reviews (same as "${top!.phrase.phrase}")${tieNote ? `, and ${tieNote}` : ", ranked behind in review order"}.`;
    } else {
      whyNot = `Mentioned in ${c.phrase.reviews} reviews (more than "${top!.phrase.phrase}"'s ${top!.phrase.reviews}), ${tieNote ? `but ${tieNote}` : "lower overall score"}.`;
    }
    return { what: c.phrase.phrase, whyNot };
  });
  if (top && occasion && !top.occasion && alternatives.length < 3) {
    alternatives.push({ what: `${occasion.sells[vertical]} for ${occasion.name}`, whyNot: "No review mentions it yet; the owner can say if the shop makes it." });
  }

  const cta = "Order on WhatsApp or visit today";
  const spokenParts = [
    confidence === "thin" ? "Abhi data kam hai, isliye main pehle aapse poochunga." : `Iss hafte "${promote.what}" promote karo.`,
    ...reasons.slice(0, 3).map((r) => r.spoken),
    promote.hook && promote.basis === "customer_phrase" ? `Reel ka pehla line hoga: "${promote.hook}".` : "",
    avoid?.spoken ?? "",
    askOwner ?? "",
  ].filter(Boolean);

  return WeeklyMove.parse({
    id: `wm_${randomUUID().slice(0, 12)}`,
    reportId: report.id,
    generatedAt: (o.now ?? (() => new Date()))().toISOString(),
    shop: report.shop.title,
    vertical,
    promote,
    reasons: reasons.length ? reasons.slice(0, 4) : [{ kind: "customers", text: "Not enough repeated praise in the reviews to choose for the owner.", spoken: "Reviews mein koi baat baar-baar nahi aati.", evidence: [] }],
    ...(occasionOut ? { occasion: occasionOut } : {}),
    ...(avoid ? { avoid } : {}),
    format: { kind: "reel", seconds: 20, cta, channels: ["Instagram Reels", "WhatsApp Status"] },
    confidence,
    confidenceWhy,
    ...(askOwner ? { askOwner } : {}),
    alternatives,
    spoken: spokenParts.join(" "),
  });
}

/**
 * The owner answered Scout's question ("what sells most, and what do people come back for?"). Their own words become
 * this week's move: the first thing they name, said back to them, with the street's reasons kept underneath. Pure; the
 * report is not re-read, so answering costs no provider calls. Returns the move unchanged when nothing usable was said.
 */
export function withOwnerAnswer(move: WeeklyMove, ownerSays: string): WeeklyMove {
  const said = ownerSays.replace(/\s+/g, " ").trim().slice(0, 300);
  const first = said.split(/[,.;!?।]|\s(?:aur|and|but|lekin|par|kyunki|because)\s/i)[0]!.trim();
  const item = first.replace(/^(?:hamare yahan|humare yahan|yahan|sabse zyada|sabse jyada|most(?:ly)?|we sell|log)\s+/i, "").split(" ").slice(0, 6).join(" ");
  if (!/\p{L}{3}/u.test(item)) return move;
  const kept = move.reasons.filter((r) => r.evidence.length > 0 || r.kind !== "customers").slice(0, 3);
  const occasion = move.reasons.find((r) => r.kind === "occasion");
  return WeeklyMove.parse({
    ...move,
    promote: { what: item, hook: item, basis: "ask_owner" },
    reasons: [{ kind: "customers", text: `You said: "${said}"`, spoken: `Aapne bataya: ${item}.`, evidence: [] }, ...kept],
    confidence: "fair",
    confidenceWhy: "You named it. The reviews and the calendar do not argue against it.",
    askOwner: undefined,
    spoken: [`Iss hafte "${item}" promote karo. Aapne khud bataya ki log iske liye aate hain.`, occasion?.spoken ?? ""].filter(Boolean).join(" "),
  });
}
