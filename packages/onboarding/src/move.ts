import { randomUUID } from "node:crypto";
import { WeeklyMove, type MoveEvidence, type MoveReason, type Occasion, type StreetPhrase, type StreetReport, type Vertical } from "@scout/contracts";
import { upcomingOccasions, verticalOf, type OccasionDef } from "./occasions.js";

/**
 * This week's move: what one shop should promote now, and why. Fixed rules over a StreetReport and the occasion calendar, so
 * every reason points at a review, a listing or a dated occasion. When the evidence is thin the move says so and asks the owner,
 * rather than inventing a product.
 *
 * Rules, in order:
 *  1. The hook is the customers' strongest praise phrase (2+ reviews). Their words beat ours.
 *  2. An occasion within 21 days that this kind of shop sells for sets the timing; a phrase that matches the occasion wins.
 *  3. The street decides the framing: rivals buying ads means "be the one they talk about"; nobody advertising means "cheap reach".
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

export function buildWeeklyMove(o: WeeklyMoveOptions): WeeklyMove {
  const { report } = o;
  const vertical = o.vertical ?? verticalOf(report.shop.category);
  const occasions = upcomingOccasions(vertical, o.today, HORIZON_DAYS);
  const praise = report.phrases.filter((p) => p.tone === "praise" || (p.tone === "neutral" && (p.meanRating ?? 0) >= 3.5));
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

  // The street: who is paying for attention.
  const checked = report.rivals.filter((r) => r.runsMetaAds !== undefined);
  const advertisers = checked.filter((r) => r.runsMetaAds);
  if (checked.length) {
    reasons.push(
      advertisers.length
        ? {
            kind: "street",
            text: `${advertisers.length} of ${checked.length} nearby rivals run Meta ads (${advertisers.map((a) => a.title).join(", ")}). A reel in customers' own words is how a shop without an ad budget stands out.`,
            spoken: top
              ? `Paas ki ${advertisers.length} dukaanein ads pe paisa laga rahi hain. Aapke paas unse achhi cheez hai: customers ki apni baat.`
              : `Paas ki ${advertisers.length} dukaanein ads pe paisa laga rahi hain.`,
            evidence: advertisers.slice(0, 3).map((a) => ({ label: `${a.title} in the Meta Ad Library`, ...(a.adsUrl ? { url: a.adsUrl } : {}) })),
          }
        : {
            kind: "street",
            text: `None of the ${checked.length} nearest rivals runs Meta ads, so a good reel has little paid competition nearby.`,
            spoken: `Aas-paas koi ad nahi chala raha. Abhi aage nikalna sasta hai.`,
            evidence: checked.slice(0, 3).map((a) => ({ label: `${a.title} in the Meta Ad Library`, ...(a.adsUrl ? { url: a.adsUrl } : {}) })),
          },
    );
  }

  // Reviews: if the shop trails the street on Google, the reel should end by asking for a review.
  const leader = [...report.rivals].filter((r) => r.rating).sort((a, b) => b.rating!.count - a.rating!.count)[0];
  const behind = Boolean(leader?.rating && report.shop.rating && leader.rating.count > report.shop.rating.count * 1.5);
  if (behind && reasons.length < 4) {
    reasons.push({
      kind: "reviews",
      text: `${leader!.title} has ${leader!.rating!.count.toLocaleString("en-IN")} Google reviews to the shop's ${report.shop.rating!.count.toLocaleString("en-IN")}, so the reel ends by asking for one.`,
      spoken: `Reel ke end mein Google review maangenge, kyunki ${leader!.title} ke reviews aapse kaafi zyada hain.`,
      evidence: [{ label: `${leader!.title} on Google Maps`, ...(leader!.mapsUrl ? { url: leader!.mapsUrl } : {}) }],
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

  const cta = behind ? "Order on WhatsApp, and leave us a Google review" : "Order on WhatsApp or visit today";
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
