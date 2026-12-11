#!/usr/bin/env node
/**
 * Voice and enrichment regression against a running Scout (default: production).
 *
 *   node scripts/voice-regression.mjs [baseUrl] [--noise 10] [--shops]
 *
 * 1. Questions an owner asks Scout, in Hinglish, Hindi and English, are spoken by Sarvam's voice (/v1/ai/speak),
 *    mixed with pink street noise at the given SNR (dB, ffmpeg), and heard back by Sarvam (/v1/ai/transcribe).
 *    Each is scored by the share of key words that survive; the result also runs through hero-talk's rules
 *    (would Scout treat it as a shop, ask for more, or open the Maps help?).
 * 2. With --shops, real lookups through /v1/weekly-move, reporting which enrichment layers answered (Google Maps via
 *    Treg, Meta ads, Firecrawl/Tavily web, OpenStreetMap shops and passers-by) and how long it took.
 * Calls are spaced to stay under the public AI limit (20 a minute per address).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const base = (args.find((a) => a.startsWith("http")) ?? "https://scout-cloud.vercel.app").replace(/\/$/, "");
const snr = Number(args[args.indexOf("--noise") + 1] ?? NaN);
const shops = args.includes("--shops");
const dir = mkdtempSync(join(tmpdir(), "scout-voice-"));
const H = { "x-scout-project": "voice-regression", "content-type": "application/json" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const QUESTIONS = [
  { lang: "hi-IN", said: "Meri mithai ki dukaan hai, Ajanta Sweets, Civil Lines, Bareilly", keys: ["ajanta", "sweets", "civil", "bareilly"], expect: "shop" },
  { lang: "hi-IN", said: "Is hafte main kya promote karun? Diwali ke baad sale kam hai", keys: ["hafte", "promote", "diwali", "sale"], expect: "shop" },
  { lang: "hi-IN", said: "Google Maps ka link kaise milega?", keys: ["google", "maps", "link", "kaise"], expect: "help" },
  { lang: "hi-IN", said: "मेरी किराना की दुकान है, गुप्ता जनरल स्टोर, लाल बाग़, लखनऊ", keys: ["गुप्ता", "जनरल", "स्टोर", "लखनऊ"], expect: "shop" },
  { lang: "hi-IN", said: "पास वाली दुकान कौन से ads चला रही है?", keys: ["दुकान", "ads", "चला"], expect: "shop" },
  { lang: "en-IN", said: "My bakery is Theobroma, Colaba, Mumbai. Who runs ads near my shop?", keys: ["theobroma", "colaba", "mumbai", "ads"], expect: "shop" },
  { lang: "en-IN", said: "What do my customers complain about the most?", keys: ["customers", "complain", "most"], expect: "shop" },
  { lang: "en-IN", said: "Post this reel on my Instagram", keys: ["post", "reel", "instagram"], expect: "shop" },
];

const norm = (s) => s.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\s]/gu, " ");
const score = (heard, keys) => keys.filter((k) => norm(heard).includes(norm(k))).length / keys.length;
// the same rule the hero uses to decide what was said (kept in step with hero-talk.ts by hand)
const HELP = /\b(link|kaise|kaha|kahan|kidhar|pata nahi|nahi pata|how|help|madad|samajh|maps)\b|लिंक|कैसे|कहाँ|पता नहीं|मदद/i;
const kind = (s) => (!s.trim() ? "empty" : HELP.test(s) && !/,/.test(s) ? "help" : s.trim().split(/\s+/).length < 2 ? "short" : "shop");

async function speak(text, lang) {
  const r = await fetch(`${base}/v1/ai/speak`, { method: "POST", headers: H, body: JSON.stringify({ text, lang }) });
  if (!r.ok) throw new Error(`speak ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
async function hear(audio, lang, type) {
  const r = await fetch(`${base}/v1/ai/transcribe?lang=${lang}`, { method: "POST", headers: { ...H, "content-type": type }, body: audio });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`transcribe ${r.status} ${j.error?.message ?? ""}`);
  return j.text ?? "";
}
/** Mix pink noise under the voice at `snrDb` (lower is louder noise) and encode 16 kbps Opus, like the app sends. */
function noisy(wav, snrDb, i) {
  const a = join(dir, `q${i}.wav`), b = join(dir, `q${i}.webm`);
  writeFileSync(a, wav);
  const filter = Number.isFinite(snrDb)
    ? `[0:a]aresample=16000,volume=1[v];anoisesrc=c=pink:r=16000:a=${(0.3 * Math.pow(10, -snrDb / 20)).toFixed(4)}[n];[v][n]amix=inputs=2:duration=first:normalize=0[o]`
    : "[0:a]aresample=16000[o]";
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", a, "-filter_complex", filter, "-map", "[o]", "-ac", "1", "-c:a", "libopus", "-b:a", "16k", b]);
  return readFileSync(b);
}

const rows = [];
for (const [i, q] of QUESTIONS.entries()) {
  try {
    const wav = await speak(q.said, q.lang);
    await wait(3200);
    const clip = noisy(wav, snr, i);
    const heard = await hear(clip, q.lang, "audio/webm");
    await wait(3200);
    rows.push({ lang: q.lang, said: q.said, heard, words: score(heard, q.keys), kind: kind(heard), expect: q.expect, kb: (clip.length / 1024).toFixed(1) });
  } catch (e) {
    rows.push({ lang: q.lang, said: q.said, heard: `ERROR ${e.message}`, words: 0, kind: "-", expect: q.expect, kb: "-" });
  }
}
console.log(`\nVoice: ${base}  noise ${Number.isFinite(snr) ? `${snr} dB SNR` : "none"}\n`);
for (const r of rows) console.log(`${(r.words * 100).toFixed(0).padStart(3)}%  ${r.kind === r.expect ? "ok  " : "MISS"}  ${r.lang}  ${r.kb} KB\n      said:  ${r.said}\n      heard: ${r.heard}`);
const avg = rows.reduce((s, r) => s + r.words, 0) / rows.length;
console.log(`\nkey words kept: ${(avg * 100).toFixed(0)}%   routed right: ${rows.filter((r) => r.kind === r.expect).length}/${rows.length}`);

if (shops) {
  console.log("\nEnrichment:");
  for (const q of ["Ajanta Sweets, Civil Lines, Bareilly", "Gupta General Store, Lalbagh, Lucknow", "Theobroma, Colaba, Mumbai"]) {
    const t0 = Date.now();
    const r = await fetch(`${base}/v1/weekly-move`, { method: "POST", headers: H, body: JSON.stringify({ query: q }) });
    const j = await r.json().catch(() => ({}));
    const rep = j.report;
    if (!r.ok || !rep) { console.log(`  ${q}: HTTP ${r.status} ${j.error?.message ?? ""}`); continue; }
    const layers = [
      `maps ${rep.rivals?.length ?? 0} rivals`,
      `reviews ${rep.reviewsRead ?? 0}`,
      `ads ${rep.rivals?.filter((x) => x.runsMetaAds !== undefined).length ?? 0} checked`,
      rep.web ? `web ${rep.web.mentions.length} pages via ${rep.web.source}${rep.web.photos?.length ? `, ${rep.web.photos.length} photos` : ""}` : "web -",
      rep.nearby ? `osm ${rep.nearby.total} shops, ${rep.nearby.drivers?.length ?? 0} passer-by kinds` : "osm -",
    ];
    console.log(`  ${q} (${((Date.now() - t0) / 1000).toFixed(1)} s): ${layers.join(" · ")}\n    move: ${j.move?.headline ?? j.move?.spoken ?? "-"}`);
    await wait(4000);
  }
}
