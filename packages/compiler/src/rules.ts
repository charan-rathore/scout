import { ResearchOp, type Scope, type ScopePatch, type TaskKind } from "@scout/contracts";
import { normalizeSpeech } from "./speech.js";

export interface CompileContext {
  /** The investigation the user is looking at, if any. */
  current?: { revision: number; parentRevision: number | null; scope: Scope };
  /** Frozen capture context: what "this" / "yeh" refers to. */
  capture?: { id: string; title?: string; selectedText?: string };
  /**
   * The owner's own business, from their confirmed profile. "I liked Cadbury's Diwali reels, make one like that" is about their shop:
   * the research is for what they sell, with the other brand's idea as the angle, not a search for that brand's ads in Hindi.
   */
  business?: { name?: string; category?: string; offerings?: string[]; city?: string };
}

/** Festivals and occasions, said in English, Hinglish or Devanagari, as the English words a search engine or ad library indexes. */
const OCCASIONS: Array<[RegExp, string]> = [
  [/\b(?:diwali|deepavali|divali)\b|दिवाली|दीवाली|दीपावली/iu, "Diwali"],
  [/\b(?:raksha\s*bandhan|rakhi)\b|रक्षाबंधन|रक्षा बंधन|राखी/iu, "Raksha Bandhan"],
  [/\bholi\b|होली/iu, "Holi"],
  [/\beid\b|ईद/iu, "Eid"],
  [/\bchristmas\b|क्रिसमस/iu, "Christmas"],
  [/\b(?:navratri|durga\s*puja)\b|नवरात्रि|नवरात्र/iu, "Navratri"],
  [/\bkarwa?\s*chauth\b|करवा\s*चौथ/iu, "Karva Chauth"],
  [/\bbhai\s*dooj\b|भाई\s*दूज/iu, "Bhai Dooj"],
  [/\b(?:wedding|shaadi|shadi)\b|शादी/iu, "wedding"],
  [/\bvalentine/iu, "Valentine's Day"],
];
const GIFT_CUE = /\bgift|तोहफ|उपहार|गिफ्ट/iu;
/** Asking for something to be made or found: a reel, an ad, a video. */
const MAKE_CUE = /\b(?:reels?|ads?|advert\w*|videos?|campaigns?|promos?)\b|रील|विज्ञापन|वीडियो/iu;
const DEVANAGARI = /[\u0900-\u097F]/;
const MAKE_VERB = /\b(?:make|create|shoot|bana\w*|bano)\b|बना/iu;
/** The tasks a new investigation runs by default; search trends are in because hooks open on what buyers look for now (TREND-01). */
export const DEFAULT_TASKS: TaskKind[] = ["comparable_ads", "consumer_discussions", "search_trends"];
/** "Waisi reel bana sakte hain?": asking for a reel or ad to be made, which needs the customers' words and the trends as well as ads. */
export const wantsMade = (text: string) => MAKE_CUE.test(text) && MAKE_VERB.test(text);

/** "रक्षाबंधन और दिवाली पर gift" -> ["Raksha Bandhan gifting", "Diwali gifting"]. */
export function occasionTopics(text: string): string[] {
  const gift = GIFT_CUE.test(text);
  return OCCASIONS.filter(([re]) => re.test(text)).map(([, name]) => (gift ? `${name} gifting` : name));
}

/** Everything the rules found, before deciding which operation it is. Also used by the model guard. */
export interface Extracted {
  priceMax?: number | null;
  priceMin?: number | null;
  brandOrigin?: "indian" | "any";
  category?: string;
  topics: string[];
  exclude: string[];
  tasks: TaskKind[];
  preserve: TaskKind[];
  restore?: "original" | "previous" | "ambiguous" | number;
  exportFormat?: "markdown" | "obsidian" | "google_docs";
  deictic: boolean;
  /**
   * The user pointed at the attached capture ("find more like this", "yeh opening ..."). Only then may the capture's own
   * title and text stand in for a subject they did not name. Naming their own subject ("the CRED ad") is not a reference.
   */
  refersToCapture: boolean;
  /** What the user is asking about, in their own words, when it is not one of the common categories below. Never enforced on a model. */
  subject?: string;
  /** "Make it similar to Cadbury Diwali gifting": something named to model the work on. Only a revision reads it. */
  reference?: string;
  revisionCue: boolean;
  /** The user said to keep something ("keep", "rehne do", "mat badlo"). Gates any model-proposed `preserve`. */
  keepCue: boolean;
  /** The weekly-move ask: "iss hafte kya promote karu?" (MOVE-02). Not an investigation. */
  weeklyMove: boolean;
}

/**
 * Canonical names for common categories, so "SPF", "sunblock" and "sunscreens" share one category (and one cache key). This is a
 * hint, not a limit: any other subject is taken from the user's words (see `subjectFrom`) or proposed by the model.
 */
const CATEGORIES: Array<[RegExp, string]> = [
  [/\bsun ?screens?\b|\bspf\b|\bsunblock\b/i, "sunscreen"],
  [/\bmoisturi[sz]ers?\b/i, "moisturiser"],
  [/\bface ?wash(es)?\b|\bcleansers?\b/i, "face wash"],
  [/\bserums?\b/i, "serum"],
  [/\bshampoos?\b/i, "shampoo"],
  [/\bhair ?oils?\b/i, "hair oil"],
  [/\blipsticks?\b|\blip ?balms?\b/i, "lip care"],
  [/\bkajal\b|\bkohl\b|\beyeliners?\b/i, "kajal"],
  [/\bdeodorants?\b|\bdeos?\b/i, "deodorant"],
];

const TOPICS: Array<[RegExp, string]> = [
  [/white ?cast|safed (parat|layer)|white layer/i, "white cast"],
  [/\bsticky\b|chip ?chip/i, "sticky feel"],
  [/\bgreasy\b|\boily\b|tel(iya)?\b/i, "greasy feel"],
  [/\bpilling\b/i, "pilling"],
  [/\btan(ning)?\b/i, "tanning"],
  [/sensitive skin/i, "sensitive skin"],
  [/\bacne\b|\bpimples?\b|breakouts?/i, "acne"],
  [/\bfragrance\b|\bsmell\b|khushboo/i, "fragrance"],
  [/\bprice\b.*\bhigh\b|expensive|mehenga/i, "price sensitivity"],
];

/** Words that never name a subject: instruction verbs, filler, pronouns, "similar", nationality hints, Hinglish glue. */
const SUBJECT_STOP = new Set(
  `a an the this that these those any some more other others similar like same comparable competitor competitors related good best top new latest old
  my your our their his her its i you we they me it is are was were be can could would will should see show find get give look search check want need really
  very please also just only actually now again indian indians desi ad ads advertisement advertisements tell jaise jaisa aise tarah yeh ye iss isi ke ki ka ko hai
  hain wale wala vale aur for of about from by on in with if whether and or to so do does did make say said love liked interesting nice great cool free paid
  video videos creative creatives campaign campaigns hook opening one ones there here what which who how why many much up down out into over under below above
  at as not no yes liye lie dikhao dikhaiye dikha dhundo dhundho dhoondo dhoondh khojo batao bataiye bata dekho dekhiye karo kijiye kya kuch mein me se par bhi ab`.split(/\s+/),
);
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}&'-]+/gu, " ").split(/\s+/).filter(Boolean);

/**
 * What is the user asking about, when it is not a known category? Deterministic and deliberately conservative: it only reads two
 * shapes, "ads for / about / of X" and "X ad(s)", and gives up (the caller asks) rather than invent a subject. With a model on, the
 * model reads the whole sentence; this keeps the offline path useful for any kind of product, service or topic.
 */
export function subjectFrom(t: string): string | undefined {
  const text = t.replace(/\s+/g, " ").trim();
  const after = text.match(/\b(?:ads?|advertisements?|creatives?|campaigns?|videos?)\s+(?:for|of|about|from|by|on)\s+([^.,?!;]+)/i);
  if (after?.[1]) {
    const head = after[1].split(/\b(?:and|aur|check|see|whether|if|that|which|where|to|so|because|but)\b/i)[0] ?? "";
    const w = words(head);
    while (w.length && SUBJECT_STOP.has(w[0]!)) w.shift();
    while (w.length && SUBJECT_STOP.has(w[w.length - 1]!)) w.pop();
    if (w.length) return w.slice(0, 4).join(" ").slice(0, 80);
  }
  for (const m of text.matchAll(/((?:[\p{L}\p{N}&'-]+\s+){1,4})(?:ads?|advertisements?|creatives?|vigyapan)\b/giu)) {
    const w = words(m[1] ?? "");
    // "kirana store ke ads": the Hinglish glue between the subject and "ads" is not part of the subject
    while (w.length && SUBJECT_STOP.has(w[w.length - 1]!)) w.pop();
    const run: string[] = [];
    for (let i = w.length - 1; i >= 0 && !SUBJECT_STOP.has(w[i]!); i--) run.unshift(w[i]!);
    if (run.length) return run.slice(-3).join(" ").slice(0, 80);
  }
  return undefined;
}


/** Words that begin a pointer ("this", "yeh", "it"), not a name: "similar to this ad" points at the capture, it does not name a reference. */
const POINTER = new Set("this that these those it its yeh ye iss isi is yahi wahi woh".split(" "));
const REFERENCE_CUE =
  /\b(?:similar\s+(?:to|like)|more\s+like|just\s+like|(?:make|keep|build|do|want)(?:\s+it)?\s+like|inspired\s+by|in\s+the\s+style\s+of|on\s+the\s+lines\s+of|along\s+the\s+lines\s+of|same\s+(?:idea\s+)?as|modell?ed\s+on)\s+([^.,?!;]+)/i;
const REFERENCE_HINDI = /((?:[\p{L}\p{N}&'’-]+\s+){1,4})(?:jaisa|jaise|jaisi)\b/iu;

/**
 * "Make it similar to Cadbury Diwali gifting" / "Cadbury Diwali gifting jaisa banao": the thing the user wants the work modelled on.
 * It becomes the angle of the revision, so the ads and customer posts are searched with it. Deliberately conservative: a pointer
 * ("like this") is the attached capture, not a name, and a phrase that is only filler gives nothing.
 */
export function referenceFrom(t: string): string | undefined {
  const text = t.replace(/\s+/g, " ").trim();
  let raw = REFERENCE_CUE.exec(text)?.[1];
  if (raw === undefined) {
    const before = REFERENCE_HINDI.exec(text)?.[1];
    if (before) raw = before.split(/\b(?:aur|and|but|keep|while)\b/i).pop() ?? "";
  } else {
    raw = raw.split(/\b(?:and|aur|but|while|keep|with|under|below|above|only|so)\b/i)[0] ?? "";
  }
  if (!raw) return undefined;
  const w = raw.trim().split(/\s+/).filter(Boolean);
  while (w.length > 1 && /^(?:the|a|an|make|keep|want|do|build|it|my|our|your|banao|bana|karo|kar)$/i.test(w[0]!)) w.shift();
  while (w.length && /^(?:ads?|advertisements?|campaigns?|videos?|reels?|style|one|ones|wala|wali|banao|bana|do|karo|kar|please)$/i.test(w[w.length - 1]!)) w.pop();
  if (!w.length || POINTER.has(w[0]!.toLowerCase())) return undefined;
  const ref = w.slice(0, 6).join(" ").slice(0, 80).trim();
  return ref || undefined;
}

const MULTIPLIER: Record<string, number> = { k: 1_000, lakh: 100_000, lakhs: 100_000, lac: 100_000, lacs: 100_000, crore: 10_000_000, crores: 10_000_000 };
const num = (s: string) => {
  const m = s.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?)?\b/i);
  if (!m) return undefined;
  const n = Math.round(Number(m[1]) * (m[2] ? MULTIPLIER[m[2].toLowerCase()]! : 1) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

const CUR = String.raw`(?:₹|rs\.?|inr|rupees?)?\s*`;
// An amount: 500, 1,500, 5,00,000 (Indian grouping), 1.5, 1.5k, 2 k. A comma only belongs to the number when 2-3 digits follow it,
// and "k", "lakh" or "crore" only count as a multiplier when they end the word. ("under ₹500, keep the research" is 500, not 500 x "k"eep.)
const AMT = String.raw`(\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s?(?:k|lakhs?|lacs?|crores?)\b)?)`;

/**
 * "credit card ad" -> "credit card". The subject is what the user is asking about; "ad" is what they want to see of it, and the
 * research already looks for ads (`credit card ads` would search for "credit card ad ads"). Applies to rules and model alike.
 * A subject that is only such a word is left alone.
 */
export function tidySubject(category: string): string {
  const tidy = category.replace(/(?:\s+(?:ads?|advertisements?|advertising|creatives?|campaigns?))+\s*$/i, "").trim();
  return tidy || category.trim();
}

/** Apply `tidySubject` to whichever operation carries a subject. */
export function tidyOp(op: ResearchOp): ResearchOp {
  if (op.operation === "create_investigation") return { ...op, scope: { ...op.scope, category: tidySubject(op.scope.category) } };
  if (op.operation === "revise_investigation" && op.scopePatch.category) return { ...op, scopePatch: { ...op.scopePatch, category: tidySubject(op.scopePatch.category) } };
  return op;
}

/** The subject of a capture, for "find more like this": a known category in its title or text, else what its title says it is. */
function captureSubject(c: { title?: string; selectedText?: string }): string | undefined {
  const text = `${c.title ?? ""} ${c.selectedText ?? ""}`;
  return extract(text).category ?? subjectFrom(normalizeSpeech(c.title ?? ""));
}

/** Selling ask: "promote", Hinglish "badhana/badhao", Devanagari equivalents (nukta already folded by normalisation). */
/** Promote cue, including how a shopkeeper says it: "kya chalega" (what will sell), "kya bechu". */
const PROMOTE_CUE = /\b(promote|promotion|badhana|badhna|badhao|chalega|chalegi|bechu|bechun|bechein|bechna)\b|बढाना|बढाओ|बढाएं|प्रमोट|चलेगा|चलेगी|बेचूं|बेचें/iu;
/** This-week cue: "this week", "iss hafte", "agle hafte", Devanagari हफ्ते/सप्ताह. */
const WEEK_CUE = /\b(this\s+week|is+\s*hafte|agle\s+hafte)\b|हफ्ते|हफ्ता|सप्ताह/iu;

/** Pull every explicit constraint out of an English / Hindi / Hinglish instruction. */
export function extract(text: string): Extracted {
  // Devanagari / Hindi number words → Roman Hinglish tokens; English input passes through untouched.
  const t = ` ${normalizeSpeech(text).replace(/\s+/g, " ").trim()} `;
  const out: Extracted = { topics: [], exclude: [], tasks: [], preserve: [], deictic: false, refersToCapture: false, revisionCue: false, keepCue: false, weeklyMove: false };

  // ---- price
  const maxRe = [
    new RegExp(String.raw`(?:under|below|less than|upto|up to|within|max(?:imum)?|cheaper than|sub)\s*${CUR}${AMT}`, "i"),
    new RegExp(String.raw`${CUR}${AMT}\s*(?:rupees?\s*)?(?:se kam|se neeche|ke andar|tak|or less|and below|or under)`, "i"),
  ];
  const minRe = [
    new RegExp(String.raw`(?:above|over|more than|at least|minimum)\s*${CUR}${AMT}`, "i"),
    new RegExp(String.raw`${CUR}${AMT}\s*(?:rupees?\s*)?(?:se zyada|se upar|and above|or more)`, "i"),
  ];
  for (const re of maxRe) {
    const m = t.match(re);
    if (m?.[1]) {
      out.priceMax = num(m[1]);
      break;
    }
  }
  for (const re of minRe) {
    const m = t.match(re);
    if (m?.[1]) {
      out.priceMin = num(m[1]);
      break;
    }
  }
  if (/(remove|drop|forget|no|without)( the)? (price|budget) (cap|limit|filter)|any price|price (doesn'?t|does not) matter/i.test(t)) {
    out.priceMax = null;
    out.priceMin = null;
  }

  // ---- brand origin
  if (/\b(only )?indian brands?( only)?\b|\bdesi brands?\b|\bonly indian\b|\bbharatiya\b|\bmade in india\b|\bindian (d2c|companies)\b/i.test(t)) {
    out.brandOrigin = "indian";
  }
  if (/\b(all|any|international|global|foreign) brands?\b|\binclude international\b/i.test(t)) out.brandOrigin = "any";

  // ---- category, topics
  for (const [re, c] of CATEGORIES) if (re.test(t)) {
    out.category = c;
    break;
  }
  for (const [re, topic] of TOPICS) if (re.test(t) && !out.topics.includes(topic)) out.topics.push(topic);

  // ---- negation: "not Lakmé", "except Neutrogena", "Minimalist nahi"
  for (const m of t.matchAll(/\b(?:not|except|excluding|without|skip|no)\s+([A-Z][\p{L}'’.&-]+(?:\s+[A-Z][\p{L}'’.&-]+)?)/gu)) {
    if (m[1] && !/^(I|Indian|Hindi|English)$/.test(m[1])) out.exclude.push(m[1]);
  }
  for (const m of t.matchAll(/\b([A-Z][\p{L}'’.&-]+)\s+(?:nahi|nahin|mat)\b/gu)) if (m[1]) out.exclude.push(m[1]);
  // "Lakmé ko hata do", "Lakmé hatao", "Lakmé mat dikhao"
  for (const m of t.matchAll(/\b([A-Z][\p{L}'’.&-]+)\s+(?:ko\s+)?(?:hata\s*do|hata\s*dena|hatao|nikal\s*do|mat\s*dikhao)\b/gu)) if (m[1]) out.exclude.push(m[1]);

  // ---- tasks
  if (/(similar|comparable|competitor|other|more|related|aise|jaise)[^.]{0,40}\bads?\b|\bad librar(y|ies)\b|\bads? (from|by|of)\b|\bcreatives?\b/i.test(t)) {
    out.tasks.push("comparable_ads");
  }
  if (/customers?|consumers?|complain|reviews?|reddit|discussions?|people (say|think)|log kya|kya bol|objections?|feedback/i.test(t)) {
    out.tasks.push("consumer_discussions");
  }
  if (/\bprices?\b|\bpricing\b|kitne ka|\bcost\b|\bmrp\b/i.test(t) || out.priceMax || out.priceMin) out.tasks.push("price_check");
  if (/\btrend(?:s|ing)?\b|\bsearch(?:es)? (?:trends?|volume|interest|data)\b|\b(?:people|buyers|customers|log) (?:are )?search(?:ing)?\b|\bwhat (?:people|buyers|customers) (?:are )?(?:searching|looking for)\b|\b(?:dhoond|dhund|khoj)\s*rahe\b|\bdemand\b|ट्रेंड|सर्च/iu.test(t)) {
    out.tasks.push("search_trends");
  }

  // ---- preservation: "keep the customer research", "customer research rehne do"
  const keep = /(keep|retain|preserve|don'?t (lose|touch|redo)|rakho|rehne do|mat badlo|same rakho)/i;
  if (keep.test(t)) {
    out.keepCue = true;
    if (/(customer|consumer|discussion|complaint|review|reddit)/i.test(t)) out.preserve.push("consumer_discussions");
    if (/\b(the|earlier|previous) ads\b|ads? (research|findings)/i.test(t) && !/focus/i.test(t)) out.preserve.push("comparable_ads");
    // "keep the customer research" names a task to keep, not one to rerun
    out.tasks = out.tasks.filter((k) => !out.preserve.includes(k));
  }

  // ---- restore / export
  if (/\b(?:rewind|go back|restore|revert|wapas|pehle wala|original (?:one|version|investigation)|undo)\b/i.test(t)) {
    const command = t.trim().replace(/[.!?]+$/, "").trim().replace(/^please\s+/i, "");
    // Spoken numbers belong to the version slot only. In ordinary Hindi "do" can also be a verb.
    const version = /^(?:rewind to|restore|revert(?: to)?|go back to) (?:revision|version|v)\s*([a-z]+|\d+)$/i.exec(command)
      ?? /^(?:version|वर्जन|revision) ([^ ]+) (?:par|pe|पर) wapas (?:jao|जाओ)$/i.exec(command);
    const first = /^(?:rewind to|restore|revert to|go back to) (?:the )?(?:original|first) (?:plan|version|revision)$/i.test(command);
    const back = /^(pehle wala|pichle|pichla) (?:plan|प्लान|version|वर्जन) (?:par|pe|पर) wapas (?:jao|जाओ)$/i.exec(command);
    if (version) {
      const word = version[1]!.toLowerCase();
      const slot = [["one", "ek", "एक"], ["two", "do", "दो"], ["three", "teen", "तीन"], ["four", "chaar", "चार"], ["five", "paanch", "पांच"]]
        .findIndex(words => words.includes(word));
      out.restore = /^\d+$/.test(word) ? Number(word) : slot >= 0 ? slot + 1 : "ambiguous";
    } else if (back) out.restore = back[1]!.toLowerCase() === "pehle wala" ? "original" : "previous";
    else if (first || /^rewind to (?:the )?original$/i.test(command)) out.restore = "original";
    else if (/^(?:undo|rewind|go back|wapas|(?:restore|revert to|go back to) (?:the )?(?:previous|pichla)(?: (?:one|version|revision))?)$/i.test(command)) out.restore = "previous";
    else if (/^(?:(?:go back to|restore|revert to) (?:the )?original|(?:(?:go back to|restore|revert to) (?:the )?)?original (?:one|version|investigation)|pehle wala(?: (?:par|पर))?(?: wapas(?: (?:jao|जाओ))?)?)$/i.test(command)) out.restore = "original";
    else out.restore = "ambiguous";
  }
  if (/\bexport\b|\bbrief\b.*(make|create|banao|bana do)|(make|create|banao)[^.]*\bbrief\b|\b(send|push|put|save|share)\b[^.]{0,30}\b(google docs?|docs|obsidian)\b|\b(google docs?|obsidian)\b[^.]{0,30}\b(send|push|save|share)\b|\bobsidian\b/i.test(t)) {
    out.exportFormat = /google|docs/i.test(t) ? "google_docs" : /obsidian/i.test(t) ? "obsidian" : "markdown";
  }

  out.deictic = /\b(this|that|these|yeh|ye|yahi|is|iss)\b/i.test(t);
  out.refersToCapture =
    /\b(?:like|jaise|jaisa|similar to|isi tarah)\s+(?:this|that|yeh|ye|is|iss|isi)\b/i.test(t) ||
    /\b(?:this|that|yeh|ye|isi|iss|is)\s+(?:ad|ads|video|opening|hook|creative|reel)\b/i.test(t) ||
    /\b(?:this|that|yeh|ye|isi|iss)\s+(?:one|wala|vala|vali|jaisa|jaise|tarah)\b/i.test(t) ||
    /\b(?:this|that|yeh|ye|isi|iss)\s*[.?!]*\s*$/i.test(t);
  if (!out.category) out.subject = subjectFrom(t);
  out.reference = referenceFrom(t);
  // Occasions lead the angle, in English, whichever script they were said in (the raw text, since romanisation may not cover them).
  // One already inside what the user named ("similar to Cadbury Diwali gifting", "Diwali sweets ads") is not added twice.
  const named = [out.reference, out.subject, out.category, ...out.topics].filter((n): n is string => !!n).map((n) => n.toLowerCase());
  const said = (o: string) => named.some((n) => n.includes(o.split(" ")[0]!.toLowerCase()));
  out.topics = [...new Set([...occasionTopics(text).filter((o) => !said(o)), ...out.topics])];
  out.revisionCue = /\b(actually|instead|focus|only|now|also|change|switch|narrow|but|balki|sirf|ab)\b/i.test(t);
  // "Iss hafte kya promote karu?" asks for this week's move (MOVE-02), not an investigation. It needs a promote cue
  // and a week cue together: either alone stays an ordinary instruction ("promote the reel" has no week, "is hafte ke
  // ads" asks nothing about promoting).
  out.weeklyMove = PROMOTE_CUE.test(t) && WEEK_CUE.test(t);
  out.exclude = [...new Set(out.exclude)];
  out.tasks = [...new Set(out.tasks)];
  return out;
}

function patchFrom(x: Extracted, current: Scope): ScopePatch {
  const p: ScopePatch = {};
  if (x.priceMax !== undefined) p.priceMax = x.priceMax;
  if (x.priceMin !== undefined) p.priceMin = x.priceMin;
  if (x.brandOrigin && x.brandOrigin !== current.brandOrigin) p.brandOrigin = x.brandOrigin;
  if (x.category && x.category !== current.category) p.category = x.category;
  // A named reference leads the angle: the searches read the first topic, so it must be first to shape them.
  const named = [...(x.reference ? [x.reference] : []), ...current.topics, ...x.topics];
  const seen = new Set<string>();
  const topics = named.filter((t) => !seen.has(t.toLowerCase()) && !!seen.add(t.toLowerCase())).slice(0, 8);
  if (topics.join("\u0000") !== current.topics.join("\u0000")) p.topics = topics;
  const exclude = [...new Set([...current.exclude, ...x.exclude])];
  if (exclude.length !== current.exclude.length) p.exclude = exclude;
  return p;
}

/** The first revision and the latest earlier ones (a clarification holds four), each a sentence that restores it as is. */
function restoreOptions(current: number): string[] {
  const earlier = Array.from({ length: current - 1 }, (_, i) => i + 1);
  return (earlier.length > 4 ? [1, ...earlier.slice(-3)] : earlier).map((n) => `Restore revision ${n}`);
}

/**
 * Deterministic compiler. Handles the demo grammar fully and refuses, with a
 * clarification, rather than guessing. A model can propose richer parses, but
 * `guardModelOp` holds it to every constraint this function extracts.
 */
export function compileRules(text: string, ctx: CompileContext = {}): ResearchOp {
  const x = extract(text);
  const cur = ctx.current;

  if (x.priceMax && x.priceMin && x.priceMin > x.priceMax) {
    return ResearchOp.parse({
      operation: "clarify",
      reason: "conflicting_constraints",
      question: `You said above ₹${x.priceMin} and under ₹${x.priceMax}. Which one should I use?`,
      options: [`Under ₹${x.priceMax}`, `Above ₹${x.priceMin}`],
    });
  }

  // Resolve or clarify mixed rewind requests before routing any export or research action.
  if (x.restore !== undefined && cur) {
    const target = x.restore === "original" ? 1 : x.restore === "previous" ? cur.parentRevision : x.restore;
    if (typeof target !== "number" || !Number.isSafeInteger(target) || target < 1 || target >= cur.revision) {
      return ResearchOp.parse({ operation: "clarify", reason: "ambiguous_reference", question: "Which version should I bring back?", options: restoreOptions(cur.revision) });
    }
    return ResearchOp.parse({ operation: "restore_revision", baseRevision: cur.revision, targetRevision: target });
  }

  // The weekly-move ask routes to the move, not to an investigation (MOVE-02). Deterministic: a model may propose it
  // only when the rules heard it too, and may never turn it into something else.
  if (x.weeklyMove) return ResearchOp.parse({ operation: "weekly_move" });

  if (x.exportFormat && cur) {
    return ResearchOp.parse({ operation: "export_investigation", revision: cur.revision, format: x.exportFormat });
  }

  if (cur) {
    const scopePatch = patchFrom(x, cur.scope);
    const changes = Object.keys(scopePatch).length;
    if (changes > 0 || x.preserve.length > 0 || x.tasks.length > 0) {
      return ResearchOp.parse({
        operation: "revise_investigation",
        baseRevision: cur.revision,
        scopePatch,
        preserve: x.preserve,
        requestedTasks: x.tasks,
      });
    }
    return ResearchOp.parse({
      operation: "clarify",
      reason: "unsupported",
      question: "What should change? For example: a price cap, Indian brands only, or a new angle.",
      options: ["Under ₹500", "Indian brands only", "Focus on customer complaints"],
    });
  }

  // ---- new investigation
  // The user's own words name the subject. The attached capture only fills it in when they point at it ("like this", "yeh opening").
  const fromCapture = ctx.capture && x.refersToCapture ? captureSubject(ctx.capture) : undefined;
  // Asked for a reel or an ad without naming a subject ("Cadbury jaisi Diwali reel banao"): it is for the owner's own business.
  // Not when they point at an ad Scout has not been shown ("make a reel like this"): that asks which ad, not a search of the shop.
  const unseen = x.refersToCapture && !ctx.capture;
  const forShop = !unseen && ctx.business?.category && (MAKE_CUE.test(text) || x.topics.length) ? ctx.business.category : undefined;
  const named = x.category ?? x.subject;
  const category = (named && !DEVANAGARI.test(named) ? named : undefined) ?? fromCapture ?? forShop ?? named;
  if (!category) {
    return ResearchOp.parse({
      operation: "clarify",
      reason: x.deictic && !ctx.capture ? "ambiguous_reference" : "missing_category",
      question: x.deictic && !ctx.capture
        ? "I don't have what you're looking at yet. Capture the ad first, or tell me what it is about."
        : "What is this about? Tell me the product, service or topic in your own words.",
      options: [],
    });
  }
  const tasks: TaskKind[] = x.tasks.length ? x.tasks : DEFAULT_TASKS;
  return ResearchOp.parse({
    operation: "create_investigation",
    scope: {
      objective: text.trim().slice(0, 400),
      market: "IN",
      category,
      topics: x.topics,
      brandOrigin: x.brandOrigin ?? "any",
      ...(x.priceMax ? { priceMax: x.priceMax } : {}),
      ...(x.priceMin ? { priceMin: x.priceMin } : {}),
      currency: "INR",
      exclude: x.exclude,
      ...(ctx.capture ? { captureId: ctx.capture.id } : {}),
    },
    requestedTasks: tasks,
  });
}
