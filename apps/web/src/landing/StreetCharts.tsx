import type { Turn } from "../lib/turn-clock";
import { useEffect, useRef, useState, type Ref } from "react";
import type { StreetReport } from "@scout/contracts";
import { prefetchSpeech, speakSmart, stopSpeaking, whenSpeechIdle } from "../lib/voice";
import { Bird } from "./Bird";
import { barWidth, customerView, median, offsetMetres, reviewBars, shortCount, showLang, type ShowLang } from "./street-viz";
import { SourceMark } from "./SourceMark";
import { sourceOf } from "./sources";
import "../styles/street-charts.css";

/**
 * The street report as pictures a shopkeeper reads at a glance, and as Scout's voice for one who would rather listen:
 * where the rivals are, who has more reviews, how the stars compare, and the words customers keep using.
 * Every mark is a listing or a review Scout read; hovering one names it.
 */
export function StreetCharts({ report }: { report: StreetReport }) {
  const lang = useShowLang();
  return (
    <section className="sc" aria-label="Your street, in pictures">
      <div className="sc-sheet">
        <StreetPlot report={report} />
        <ReviewBars report={report} />
        <RatingStrip report={report} />
        <CustomerSays report={report} lang={lang} />
        {!!report.web?.photos?.length && <Photos photos={report.web.photos} lang={lang} />}
        {report.nearby?.drivers?.length ? <Passersby nearby={report.nearby} lang={lang} /> : null}
        {report.nearby && report.nearby.total > 0 && <Nearby nearby={report.nearby} lang={lang} />}
        {report.web && <OnTheWeb web={report.web} />}
      </div>
    </section>
  );
}

/** Setup shows a few of these cards beside its steps, and only the ones with something in them. */
export function StreetCards({ report, show }: { report: StreetReport; show: "customers" | "place" }) {
  const lang = useShowLang();
  if (show === "place") {
    return <><StreetPlot report={report} />{!!report.web?.mentions.length && <OnTheWeb web={report.web} />}</>;
  }
  const said = customerView(report);
  return (
    <>
      {said.love.length + said.fix.length + said.catalogue.length > 0 && <CustomerSays report={report} lang={lang} />}
      <ReviewBars report={report} />
    </>
  );
}

/** The first two sentences: what the owner needs at a glance. The rest waits until they ask. */
export function summaryOf(text: string): { short: string; rest: boolean } {
  const parts = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?।])\s+/);
  return { short: parts.slice(0, 2).join(" "), rest: parts.length > 2 };
}

/** The first sentence, then the rest: prepare at most one following clip during playback. */
export function inTwoParts(text: string): string[] {
  const [first = "", ...rest] = text.split(/(?<=[.!?।])\s+/);
  return rest.length ? [first, rest.join(" ")] : [first];
}

/** Long enough to see the answer arrive, short enough that it feels like Scout telling you. */
export const AUTO_SPEAK_MS = 200;

/** Scout tells the answer out loud by itself, after a beat. Stop, replay: the button or Space. */
export function ScoutSays({ text, replay, cardRef, auto = false, turn }: { turn?: Turn; text: string; auto?: boolean; replay?: boolean; cardRef?: Ref<HTMLDivElement> }) {
  const [audible, setAudible] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [open, setOpen] = useState(false);
  const { short, rest } = summaryOf(text);
  const said = useRef(false);
  const parts = inTwoParts(text);
  const sayFrom = (i: number) => {
    turn?.("tts");
    void speakSmart(parts[i]!, "hi-IN", true, (playedToEnd) => {
      if (playedToEnd && i + 1 < parts.length) sayFrom(i + 1);
      else setSpeaking(false);
    }, { turn, start: () => { turn?.("audio"); setAudible(true); }, stop: () => setAudible(false) }).catch(() => setSpeaking(false));
    if (parts[i + 1]) prefetchSpeech(parts[i + 1]!, "hi-IN");
  };
  const play = () => {
    said.current = true;
    setSpeaking(true);
    sayFrom(0);
  };
  const toggle = () => {
    if (speaking) {
      turn?.("interrupt");
      stopSpeaking();
      turn?.("stopped");
      return setSpeaking(false);
    }
    play();
  };
  useEffect(() => {
    if (!text || !auto) return;
    return speakAfterABeat(play);
  }, [text, auto]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable='true']") || t.closest("button, a"))) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => () => stopSpeaking(), []);
  return (
    <div className={`sc-says${audible ? " is-speaking" : said.current ? "" : " is-nudge"}`} ref={cardRef} tabIndex={-1}>
      <Bird size={52} tile={false} pose={audible ? "stand" : "sit"} />
      <p className="sc-says-text" lang="hi">
        {replay && <span className="sc-says-mode" lang="en">Sample shop, replay</span>}
        {open ? text : short}
        {rest && (
          <button type="button" className="sc-says-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {open ? "Kam dikhaiye" : "Aur bataiye"}
          </button>
        )}
      </p>
      <button type="button" className="btn btn-primary sc-says-btn" onClick={toggle} aria-pressed={speaking}>
        {speaking ? "Stop" : "Hear Scout"} <kbd>Space</kbd>
      </button>
    </div>
  );
}

/**
 * Run `play` shortly, once any line Scout is still saying has ended. A click or a key press first means the owner is
 * doing something else (typing, talking to Scout), so it stays quiet. Returns a cancel function.
 */
export function speakAfterABeat(play: () => void): () => void {
  let cancelIdle = () => {};
  const cancel = () => {
    clearTimeout(timer);
    cancelIdle();
    window.removeEventListener("click", cancel, true);
    window.removeEventListener("keydown", cancel, true);
  };
  const timer = setTimeout(() => { cancelIdle = whenSpeechIdle(() => { cancel(); play(); }); }, AUTO_SPEAK_MS);
  window.addEventListener("click", cancel, true);
  window.addEventListener("keydown", cancel, true);
  return cancel;
}

/** The street from above: the shop at the centre, each rival at its real distance and direction, rings at 250 m steps. */
function StreetPlot({ report }: { report: StreetReport }) {
  const { shop } = report;
  if (shop.lat === undefined || shop.lng === undefined) return null;
  const pts = report.rivals
    .filter((r) => r.lat !== undefined && r.lng !== undefined)
    .map((r) => ({ r, ...offsetMetres({ lat: shop.lat!, lng: shop.lng! }, { lat: r.lat!, lng: r.lng! }) }));
  if (!pts.length) return null;
  const far = Math.max(250, ...pts.map((p) => Math.hypot(p.dx, p.dy)));
  const ringStep = [250, 500, 1000, 2000, 5000].find((step) => far / step <= 4) ?? 10_000;
  const reach = Math.ceil(far / ringStep) * ringStep;
  const S = 150 / reach; // svg units per metre, plot radius 150
  const rings = Array.from({ length: reach / ringStep }, (_, i) => (i + 1) * ringStep);
  const ads = pts.filter((p) => p.r.runsMetaAds).length;
  return (
    <figure className="sc-card sc-plot" data-ask-card="plot">
      <figcaption><b>Who is around you</b><span>{pts.length} similar {pts.length === 1 ? "shop" : "shops"} within {reach >= 1000 ? `${reach / 1000} km` : `${reach} m`}</span></figcaption>
      <svg viewBox="-170 -170 340 340" role="img" aria-label={`${shop.title} at the centre with ${pts.length} similar ${pts.length === 1 ? "shop" : "shops"} around it`}>
        {rings.map((m) => (
          <g key={m}>
            <circle r={m * S} className="sc-ring" />
            <text y={-m * S - 4} className="sc-ring-label">{m >= 1000 ? `${m / 1000} km` : `${m} m`}</text>
          </g>
        ))}
        {pts.map(({ r, dx, dy }, i) => (
          <g key={r.title + i} data-ask-key={r.title} className={`sc-dot${r.runsMetaAds ? " is-ads" : ""}`} transform={`translate(${dx * S} ${-dy * S})`} style={{ animationDelay: `${i * 60}ms` }}>
            <title>{`${r.title}${r.rating ? ` · ★ ${r.rating.value.toFixed(1)} (${r.rating.count.toLocaleString("en-IN")})` : ""} · ${Math.round(Math.hypot(dx, dy))} m${r.runsMetaAds ? " · runs Meta ads" : ""}`}</title>
            <circle r={12} className="sc-hit" />
            <circle r={r.rating ? 4 + Math.min(6, Math.log10(r.rating.count + 1) * 1.6) : 4} />
          </g>
        ))}
        <g className="sc-self" data-ask-key={shop.title}>
          <circle r={9} />
          <text y={24}>{shop.title.length > 22 ? `${shop.title.slice(0, 21)}…` : shop.title}</text>
        </g>
      </svg>
      <p className="sc-note">Bigger dot, more reviews.{ads ? ` Ringed: runs Meta ads (${ads}).` : " None of these ran Meta ads under their own name."}</p>
    </figure>
  );
}

function ReviewBars({ report }: { report: StreetReport }) {
  const bars = reviewBars(report);
  if (bars.length < 2) return null;
  const max = Math.max(...bars.map((b) => b.count));
  const mid = median(bars.filter((b) => !b.self).map((b) => b.count));
  const me = bars.find((b) => b.self);
  return (
    <figure className="sc-card sc-bars" data-ask-card="bars">
      <figcaption>
        <b><SourceMark of="maps" />Google reviews</b>
        <span>{me && mid !== undefined ? (me.count >= mid ? `You have ${Math.round(me.count / Math.max(1, mid) * 10) / 10}× the middle shop` : `${shortCount(Math.round(mid - me.count))} more to reach the middle shop`) : "Shops nearby"}</span>
      </figcaption>
      <ol>
        {bars.map((b, i) => (
          <li key={b.title + i} data-ask-key={b.title} className={b.self ? "is-self" : ""} title={`${b.title}: ${b.count.toLocaleString("en-IN")} reviews`}>
            <span className="sc-bar-name">{b.self ? "You" : b.title}</span>
            <span className="sc-bar-track"><i style={{ transform: `scaleX(${barWidth(b.count, max)})`, animationDelay: `${i * 50}ms` }} /></span>
            <span className="sc-bar-val">{shortCount(b.count)}</span>
          </li>
        ))}
      </ol>
      <p className="sc-note">Square-root scale, so small shops stay visible.</p>
    </figure>
  );
}

function RatingStrip({ report }: { report: StreetReport }) {
  const rated = [...report.rivals.filter((r) => r.rating && r.rating.count > 0).map((r) => ({ r, self: false })), ...(report.shop.rating ? [{ r: report.shop, self: true }] : [])];
  if (rated.length < 3) return null;
  const vals = rated.map(({ r }) => r.rating!.value);
  const lo = Math.min(3.5, Math.floor(Math.min(...vals) * 2) / 2);
  const x = (v: number) => ((v - lo) / (5 - lo)) * 100;
  const mid = median(rated.filter((p) => !p.self).map(({ r }) => r.rating!.value));
  const ticks = Array.from({ length: Math.round((5 - lo) * 2) + 1 }, (_, i) => lo + i / 2);
  return (
    <figure className="sc-card sc-stars" data-ask-card="stars">
      <figcaption><b>Star rating</b><span>{report.shop.rating && mid !== undefined ? `You ${report.shop.rating.value.toFixed(1)} · middle shop ${mid.toFixed(1)}` : "Shops nearby"}</span></figcaption>
      <div className="sc-strip">
        {ticks.map((t) => <span key={t} className="sc-tick" style={{ left: `${x(t)}%` }}>{t.toFixed(1)}</span>)}
        {mid !== undefined && <span className="sc-mid" style={{ left: `${x(mid)}%` }} title={`Middle shop: ${mid.toFixed(1)}`} />}
        {rated.map(({ r, self }, i) => (
          <span key={r.title + i} data-ask-key={r.title} className={`sc-star${self ? " is-self" : ""}`} style={{ left: `${x(r.rating!.value)}%`, top: self ? "50%" : `${30 + ((i * 37) % 40)}%` }}
            title={`${self ? "You" : r.title}: ★ ${r.rating!.value.toFixed(1)}`} />
        ))}
      </div>
    </figure>
  );
}

const KIND_LABEL = { own: "Your site", listing: "Listing", social: "Social", news: "News", other: "Mention" } as const;

/** Where the shop is found beyond Google Maps (Firecrawl): delivery and listing apps, social, news, its own site. */
function OnTheWeb({ web }: { web: NonNullable<StreetReport["web"]> }) {
  const missing = ["zomato.com", "swiggy.com", "justdial.com", "instagram.com"].filter((s) => !web.mentions.some((m) => m.site === s));
  return (
    <figure className="sc-card sc-web" data-ask-card="web">
      <figcaption><b>On the web</b><span>{web.mentions.length} pages name you · via Firecrawl</span></figcaption>
      {web.site?.description && <p className="sc-web-own">Your site says: “{web.site.description}”</p>}
      <ul>
        {web.mentions.map((m) => (
          <li key={m.url} data-ask-key={m.site} className={`is-${m.kind}`}>
            <a href={m.url} target="_blank" rel="noreferrer">
              <span className="sc-web-mark"><SourceMark of={sourceOf(m.url)} /></span>
              <b>{m.site}</b>
              <span className="sc-web-kind">{KIND_LABEL[m.kind]}</span>
              {m.stat && <span className="sc-web-stat">{m.stat}</span>}
            </a>
          </li>
        ))}
      </ul>
      {missing.length > 0 && <p className="sc-note">Not found on: {missing.join(", ")}. Customers search there too.</p>}
    </figure>
  );
}

/** The page's language follows the owner's (set when they speak): Hindi shows Devanagari, otherwise English. */
function useShowLang(): ShowLang {
  const [lang, setLang] = useState<ShowLang>(() => showLang());
  useEffect(() => {
    const on = (e: Event) => setLang((e as CustomEvent<ShowLang>).detail);
    window.addEventListener("scout:lang", on);
    return () => window.removeEventListener("scout:lang", on);
  }, []);
  return lang;
}

const T = {
  en: { title: "What your customers are telling you", sub: (n: number) => `from ${n} recent reviews`, love: "They love", loveDo: "Put these in your reel", fix: "They complain about", fixDo: "Fix before you pay for ads", stock: "Items listed online", stockDo: "Check price and availability before promoting.", none: "Not enough written reviews yet. Invite customers to leave honest feedback.", inReviews: (n: number) => `${n} reviews`, listed: "online listing", menu: "online menu", photos: "Real photos of your shop", photosSub: "Posted online by customers and listings. Not made by AI." },
  hi: { title: "आपके ग्राहक क्या कह रहे हैं", sub: (n: number) => `${n} नए रिव्यू से`, love: "उन्हें पसंद है", loveDo: "रील में यही दिखाइए", fix: "उनकी शिकायत", fixDo: "विज्ञापन से पहले ठीक कीजिए", stock: "ऑनलाइन लिस्ट में दिखे आइटम", stockDo: "प्रचार से पहले दाम और उपलब्धता की पुष्टि करें।", none: "अभी लिखे हुए रिव्यू कम हैं। ग्राहकों से अपनी सच्ची राय लिखने को कहें।", inReviews: (n: number) => `${n} रिव्यू`, listed: "ऑनलाइन लिस्टिंग", menu: "ऑनलाइन मेन्यू", photos: "आपकी दुकान की असली तस्वीरें", photosSub: "ग्राहकों और लिस्टिंग ने ऑनलाइन डालीं। AI से नहीं बनीं।" },
} as const;

/** One stroke for each review, bundled in fives the way a shopkeeper counts. Past twenty the number says it better. */
function Tally({ n }: { n: number }) {
  if (n > 20) return null;
  const strokes = Array.from({ length: n }, (_, i) => {
    const x = Math.floor(i / 5) * 24 + 2;
    return i % 5 === 4 ? `M${x - 2} 12L${x + 16} 3` : `M${x + (i % 5) * 4} 2l${i % 2 ? -0.8 : 0.6} 12`;
  });
  const width = Math.ceil(n / 5) * 24 - (n % 5 ? (5 - (n % 5)) * 4 : 0);
  return <svg className="sc-tally" width={width} height={16} viewBox={`0 0 ${width} 16`} aria-hidden><path d={strokes.join("")} /></svg>;
}

/** A word customers keep using, how many reviews use it, and one of them. */
function Said({ phrase, reviews, example, count }: { phrase: string; reviews: number; example?: string; count: string }) {
  const line = example?.replace(/^["“]+|["”]+$/g, "");
  return (
    <li data-ask-key={phrase} title={example}>
      <p className="sc-said"><b>“{phrase}”</b><small><Tally n={reviews} />{count}</small></p>
      {line && <blockquote>{line}</blockquote>}
    </li>
  );
}

/** What reviews actually say, alongside separately sourced items to verify with the owner. */
function CustomerSays({ report, lang }: { report: StreetReport; lang: ShowLang }) {
  const t = T[lang];
  const v = customerView(report);
  const empty = !v.love.length && !v.fix.length && !v.catalogue.length;
  return (
    <figure className="sc-card sc-cust" data-ask-card="words" lang={lang === "hi" ? "hi" : "en"}>
      <figcaption><b>{t.title}</b><span>{t.sub(report.reviewsRead)}</span></figcaption>
      {empty ? <p className="sc-empty">{t.none}</p> : (
        <div className="sc-cust-cols">
          {/* an empty column is noise: show only what customers actually said */}
          {v.love.length > 0 && <section className="is-love">
            <h4>{t.love}</h4><p className="sc-cust-do">{t.loveDo}</p>
            <ul>{v.love.map((p) => <Said key={p.phrase} {...p} count={t.inReviews(p.reviews)} />)}</ul>
          </section>}
          {v.fix.length > 0 && <section className="is-fix">
            <h4>{t.fix}</h4><p className="sc-cust-do">{t.fixDo}</p>
            <ul>{v.fix.map((p) => <Said key={p.phrase} {...p} count={t.inReviews(p.reviews)} />)}</ul>
          </section>}
          {v.catalogue.length > 0 && <section className="is-stock">
            <h4>{t.stock}</h4><p className="sc-cust-do">{t.stockDo}</p>
            <ul>{v.catalogue.map((x) => <li key={x.item} data-ask-key={x.item}><b>{x.item}</b><small>{x.source === "menu" ? `${x.price ?? ""} ${t.menu}`.trim() : t.listed}</small></li>)}</ul>
          </section>}
        </div>
      )}
    </figure>
  );
}

/** Real photos of the shop found on the web (Tavily), each credited to where it was posted. */
function Photos({ photos, lang }: { photos: NonNullable<NonNullable<StreetReport["web"]>["photos"]>; lang: ShowLang }) {
  const t = T[lang];
  return (
    <figure className="sc-card sc-photos" data-ask-card="web">
      <figcaption><b>{t.photos}</b><span>{t.photosSub}</span></figcaption>
      <ul>
        {photos.map((p) => (
          <li key={p.url}>
            <img src={p.url} alt={p.caption ?? "Photo of the shop"} width={320} height={240} loading="lazy" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget.closest("li") as HTMLElement | null)?.remove(); }} />
            <span>{p.source}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Every shop mapped within 500 m by kind (OpenStreetMap): who else the street sells to, and how crowded each trade is. */
/** What brings people past the shop, from OpenStreetMap, and what each means for the owner's day. */
function Passersby({ nearby, lang }: { nearby: NonNullable<StreetReport["nearby"]>; lang: ShowLang }) {
  const drivers = nearby.drivers ?? [];
  return (
    <figure className="sc-card sc-pass" data-ask-card="drivers">
      <figcaption>
        <b>{lang === "hi" ? "आपके आगे से कौन गुज़रता है" : "Who walks past your shop"}</b>
        <span>{lang === "hi" ? `${nearby.radiusM} मीटर में, OpenStreetMap से` : `within ${nearby.radiusM} m, from OpenStreetMap`}</span>
      </figcaption>
      <ul className="sc-pass-list">
        {drivers.slice(0, 4).map((d) => (
          <li key={d.kind} data-ask-key={d.label.en}>
            <span className="sc-pass-n num">{d.count}</span>
            <div>
              <b lang={lang}>{d.label[lang]}</b>
              <p lang={lang}>{d.hint[lang]}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="sc-note">{lang === "hi" ? "ये मैप पर दर्ज जगहें हैं; भीड़ का पैटर्न है, गिनती नहीं।" : "Mapped places only: a pattern of who passes, not a count of people."} <a href={nearby.url} target="_blank" rel="noreferrer">OpenStreetMap</a></p>
    </figure>
  );
}

function Nearby({ nearby, lang }: { nearby: NonNullable<StreetReport["nearby"]>; lang: ShowLang }) {
  const max = Math.max(...nearby.counts.map((c) => c.count));
  return (
    <figure className="sc-card sc-bars sc-nearby">
      <figcaption>
        <b>{lang === "hi" ? `${nearby.radiusM} मीटर में सारी दुकानें` : `The whole street, ${nearby.radiusM} m around you`}</b>
        <span>{nearby.total} {lang === "hi" ? "दुकानें, OpenStreetMap से" : "mapped on OpenStreetMap"}</span>
      </figcaption>
      <ol>
        {nearby.counts.slice(0, 8).map((c, i) => (
          <li key={c.kind}>
            <span className="sc-bar-name">{c.label}</span>
            <span className="sc-bar-track"><i style={{ transform: `scaleX(${c.count / max})`, animationDelay: `${i * 50}ms` }} /></span>
            <span className="sc-bar-val">{c.count}</span>
          </li>
        ))}
      </ol>
      <p className="sc-note">{lang === "hi" ? "कम दिखें तो इसका मतलब है कम मैप हुईं, कम दुकानें नहीं।" : "Mapped by volunteers: a low count means few mapped, not few shops."} <a href={nearby.url} target="_blank" rel="noreferrer">OpenStreetMap</a></p>
    </figure>
  );
}
