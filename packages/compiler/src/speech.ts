/**
 * Speech normalisation: turns what a Hindi speech recogniser returns (Devanagari,
 * Hindi number words, spoken-rupee phrasing) into the Roman-script Hinglish tokens
 * the rule compiler already understands. English / Roman Hinglish input is returned
 * untouched, so nothing here can change an existing parse.
 *
 * Why: Chrome's hi-IN recogniser answers in Devanagari ("पाँच सौ रुपये से कम"), while
 * the rules match "500 rupees se kam". Normalising once, in front of `extract`, keeps
 * a single source of truth for what an instruction means.
 *
 * Known limits (documented in docs/architecture/decisions.md): brand names in Devanagari are not
 * transliterated (so "लैक्मे नहीं" cannot yet exclude Lakmé), and number words cover
 * 1–20, the common tens and 25/75, plus सौ / हज़ार / लाख / डेढ़ / ढाई.
 */

const DEVANAGARI = /[ऀ-ॿ]/;

export const hasDevanagari = (s: string): boolean => DEVANAGARI.test(s);

/** Fold spelling variants: composed nukta letters, nukta, chandrabindu → anusvara. */
const fold = (s: string): string => s.normalize("NFC").replace(/़/g, "").replace(/ँ/g, "ं");

const DIGITS: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

// A Devanagari "word" for lookaround purposes: letters plus combining marks.
const L = String.raw`[\p{L}\p{M}]`;
const phrase = (src: string, to: string): [RegExp, string] => [new RegExp(String.raw`(?<!${L})(?:${fold(src)})(?!${L})`, "gu"), ` ${to} `];

/** Order matters: longer / more specific phrases first, verbs like "दो" (give) before numbers. */
const PHRASES: Array<[RegExp, string]> = [
  phrase("कम\\s*से\\s*कम", "at least"),
  phrase("(?:कीमत|दाम|बजट|प्राइस)\\s*(?:की\\s*)?(?:सीमा|लिमिट|कैप)\\s*(?:हटा\\s*दो|हटाओ|हटाइए|हटा\\s*दीजिए|निकाल\\s*दो)", "remove the price cap"),
  phrase("मत\\s*बदलो", "mat badlo"),
  phrase("रहने\\s*(?:दो|दीजिए)|रख\\s*दो|रखो|रखना|वैसा\\s*ही\\s*रखो|रखिए", "rehne do"),
  phrase("पहले\\s*वाल[ाेी]", "pehle wala"),
  phrase("वापस", "wapas"),
  phrase("पिछल[ाेी]", "pichla"),
  phrase("ओरिजिनल|मूल", "original"),
  phrase("गूगल\\s*डॉक्स|गूगल\\s*डॉक|गूगल\\s*डाक्स|गूगल\\s*डाक", "google docs"),
  phrase("ऑब्सिडियन|ओब्सीडियन|ओब्सिडियन", "obsidian"),
  phrase("ब्रीफ|ब्रिफ", "brief"),
  phrase("बना\\s*दो|बनाओ|बनाइए|तैयार\\s*करो", "banao"),
  phrase("भेज\\s*दो|भेजो|भेजिए", "send"),
  phrase("रुपयों?|रुपये|रुपए|रूपये|रूपए|रु", "rupees"),
  phrase("कितने\\s*का", "kitne ka"),
  phrase("(?:से\\s*)?(?:ज्यादा|अधिक|ऊपर)", "se zyada"),
  phrase("से\\s*(?:कम|नीचे)", "se kam"),
  phrase("के\\s*(?:अंदर|भीतर)", "ke andar"),
  phrase("तक", "tak"),
  phrase("सनस्क्रीन|सन\\s*स्क्रीन|सनब्लॉक|सनस्क्रीम", "sunscreen"),
  phrase("मॉइस्चराइजर|मॉइश्चराइजर|मॉयस्चराइजर|मोइस्चराइजर|मॉश्चराइजर|मॉइस्चराइज़र|मॉइस्चराइजर", "moisturiser"),
  phrase("फेस\\s*वाश|फेसवाश|क्लींजर", "face wash"),
  phrase("सीरम", "serum"),
  phrase("शैंपू|शैम्पू", "shampoo"),
  phrase("हेयर\\s*ऑयल|बालों\\s*का\\s*तेल", "hair oil"),
  phrase("लिपस्टिक|लिप\\s*बाम", "lipstick"),
  phrase("काजल", "kajal"),
  phrase("डिओडरेंट|डियोडरेंट", "deodorant"),
  phrase("व्हाइट\\s*कास्ट|वाइट\\s*कास्ट|ह्वाइट\\s*कास्ट|सफेद\\s*(?:परत|लेयर)", "white cast"),
  phrase("चिपचिप[ाेी](?:हट)?|स्टिकी", "sticky"),
  phrase("चिकना|ग्रीसी|तैलीय", "greasy"),
  phrase("मुंहासे|पिंपल्स?|एक्ने", "acne"),
  phrase("टैनिंग", "tanning"),
  phrase("महंग[ाेी]", "mehenga"),
  phrase("विज्ञापनों|विज्ञापन|ऐड्स|एड्स|ऐड|एड", "ads"),
  phrase("ग्राहकों|ग्राहक|कस्टमर्स|कस्टमर|उपभोक्ताओं|उपभोक्ता", "customers"),
  phrase("लोग\\s*क्या\\s*(?:कह|बोल)\\w*", "log kya bol"),
  phrase("शिकायतें|शिकायत", "complain"),
  phrase("रिव्यूज़|रिव्यू|समीक्षाएं|समीक्षा", "reviews"),
  phrase("रेडिट", "reddit"),
  phrase("प्रतिस्पर्धी|प्रतियोगी|कॉम्पिटिटर", "competitor"),
  phrase("मिलते[\\s-]*जुलते|इसी\\s*तरह\\s*के|इस\\s*तरह\\s*के|ऐसे|वैसे|जैसे", "similar"),
  phrase("कीमत|दाम|मूल्य|प्राइस", "price"),
  phrase("भारतीय|इंडियन|देसी", "indian"),
  phrase("ब्रांड्स|ब्रांड|ब्रैंड", "brands"),
  phrase("केवल|सिर्फ", "only"),
  phrase("असल\\s*में|दरअसल|वास्तव\\s*में", "actually"),
  phrase("बल्कि", "balki"),
  phrase("फोकस|ध्यान\\s*दो", "focus"),
  phrase("ये|यह|यही", "yeh"),
  phrase("इसी|इस", "iss"),
];

// ---- Hindi number words (folded spellings) ----
const SMALL: Record<string, number> = {
  शून्य: 0, एक: 1, दो: 2, तीन: 3, चार: 4, पांच: 5, छह: 6, छः: 6, छे: 6, सात: 7, आठ: 8, नौ: 9, दस: 10,
  ग्यारह: 11, बारह: 12, तेरह: 13, चौदह: 14, पंद्रह: 15, पन्द्रह: 15, सोलह: 16, सत्रह: 17, अठारह: 18, उन्नीस: 19,
  बीस: 20, पच्चीस: 25, तीस: 30, चालीस: 40, पचास: 50, साठ: 60, सत्तर: 70, पचहत्तर: 75, अस्सी: 80, नब्बे: 90,
};
const MULT: Record<string, number> = { सौ: 100, सो: 100, हजार: 1000, लाख: 100000 };
const FRACTION: Record<string, number> = { डेढ: 1.5, ढाई: 2.5 };

const core = (tok: string) => fold(tok).replace(/[,;:?!]+$/g, "");

function numbersToDigits(text: string): string {
  const toks = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  const has = (o: object, k: string) => Object.hasOwn(o, k);
  const isNum = (c: string) => has(SMALL, c) || has(MULT, c) || has(FRACTION, c) || /^\d+$/.test(c);
  for (let i = 0; i < toks.length; ) {
    let c = core(toks[i]!);
    if (!isNum(c)) {
      out.push(toks[i]!);
      i++;
      continue;
    }
    // maximal run of number tokens
    let j = i;
    while (j < toks.length && isNum(core(toks[j]!))) j++;
    const run = toks.slice(i, j).map(core);
    const hasMult = run.some((r) => has(MULT, r));
    const next = toks[j] ? core(toks[j]!) : "";
    const beforeRupees = next === "rupees";
    const onlyDigits = run.every((r) => /^\d+$/.test(r));
    // A bare small number ("दो", "एक") is only a number next to rupees; otherwise it may be a verb ("दो" = give).
    if (onlyDigits || !(hasMult || beforeRupees)) {
      out.push(...toks.slice(i, j));
      i = j;
      continue;
    }
    let total = 0;
    let cur = 0;
    for (const r of run) {
      if (has(FRACTION, r)) cur = FRACTION[r]!;
      else if (has(SMALL, r)) cur += SMALL[r]!;
      else if (/^\d+$/.test(r)) cur += Number(r);
      else if (r === "सौ" || r === "सो") cur = (cur || 1) * 100;
      else if (r === "हजार") {
        total += (cur || 1) * 1000;
        cur = 0;
      } else if (r === "लाख") {
        total += (cur || 1) * 100000;
        cur = 0;
      }
    }
    out.push(String(total + cur));
    i = j;
  }
  return out.join(" ");
}

/** Devanagari digits → ASCII, Hindi phrases → Roman Hinglish tokens, Hindi number words → digits. */
export function normalizeSpeech(text: string): string {
  if (!hasDevanagari(text)) return text;
  let t = fold(text).replace(/[०-९]/g, (d) => DIGITS[d] ?? d).replace(/।/g, " . ");
  for (const [re, to] of PHRASES) t = t.replace(re, to);
  t = numbersToDigits(t);
  return t.replace(/\s+/g, " ").trim();
}
