import { useEffect, useRef, useState } from "react";
import type { StreetReport } from "@scout/contracts";
import { speakSmart, stopSpeaking } from "../lib/voice";
import { Bird } from "./Bird";
import { barWidth, median, offsetMetres, reviewBars, shortCount } from "./street-viz";

/**
 * The street report as pictures a shopkeeper reads at a glance, and as Scout's voice for one who would rather listen:
 * where the rivals are, who has more reviews, how the stars compare, and the words customers keep using.
 * Every mark is a listing or a review Scout read; hovering one names it.
 */
export function StreetCharts({ report }: { report: StreetReport }) {
  return (
    <section className="sc" aria-label="Your street, in pictures">
      <div className="sc-grid">
        <StreetPlot report={report} />
        <ReviewBars report={report} />
        <RatingStrip report={report} />
        <Phrases report={report} />
        {report.web && <OnTheWeb web={report.web} />}
      </div>
    </section>
  );
}

/** Scout reads the answer out loud. The owner presses Space (or the button); a pulse nudges them to, once. */
export function ScoutSays({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false);
  const said = useRef(false);
  const toggle = () => {
    if (speaking) {
      stopSpeaking();
      return setSpeaking(false);
    }
    said.current = true;
    setSpeaking(true);
    void speakSmart(text, "hi-IN", true, () => setSpeaking(false)).catch(() => setSpeaking(false));
  };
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
    <div className={`sc-says${speaking ? " is-speaking" : said.current ? "" : " is-nudge"}`}>
      <Bird size={52} tile={false} pose={speaking ? "stand" : "sit"} />
      <p className="sc-says-text" lang="hi">{text}</p>
      <button type="button" className="btn btn-primary sc-says-btn" onClick={toggle} aria-pressed={speaking}>
        {speaking ? "Stop" : "Hear Scout"} <kbd>Space</kbd>
      </button>
    </div>
  );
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
  const ringStep = far > 1500 ? 1000 : far > 600 ? 500 : 250;
  const reach = Math.ceil(far / ringStep) * ringStep;
  const S = 150 / reach; // svg units per metre, plot radius 150
  const rings = Array.from({ length: reach / ringStep }, (_, i) => (i + 1) * ringStep);
  const ads = pts.filter((p) => p.r.runsMetaAds).length;
  return (
    <figure className="sc-card sc-plot" data-ask-card="plot">
      <figcaption><b>Who is around you</b><span>{pts.length} similar shops within {reach >= 1000 ? `${reach / 1000} km` : `${reach} m`}</span></figcaption>
      <svg viewBox="-170 -170 340 340" role="img" aria-label={`${shop.title} at the centre with ${pts.length} similar shops around it`}>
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
        <b>Google reviews</b>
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

function Phrases({ report }: { report: StreetReport }) {
  if (!report.phrases.length) return (
    <figure className="sc-card sc-words" data-ask-card="words">
      <figcaption><b>What customers say</b><span>{report.reviewsRead} reviews read</span></figcaption>
      <p className="sc-empty">Too few written reviews to hear a pattern yet. Asking happy customers for a line on Google is the cheapest ad you can run.</p>
    </figure>
  );
  const top = Math.max(...report.phrases.map((p) => p.reviews));
  return (
    <figure className="sc-card sc-words" data-ask-card="words">
      <figcaption><b>What customers say</b><span>from {report.reviewsRead} recent reviews</span></figcaption>
      <ul>
        {report.phrases.map((p) => (
          <li key={p.phrase} data-ask-key={p.phrase} className={`is-${p.tone}`} style={{ fontSize: `${0.9 + (p.reviews / top) * 0.55}rem` }} title={`In ${p.reviews} reviews: “${p.example}”`}>
            “{p.phrase}”<small>{p.reviews}</small>
          </li>
        ))}
      </ul>
      <p className="sc-note">Blue: praise. Dashed: a complaint to fix first.</p>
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
              <span className="sc-web-kind">{KIND_LABEL[m.kind]}</span>
              <b>{m.site}</b>
              {m.stat && <span className="sc-web-stat">{m.stat}</span>}
            </a>
          </li>
        ))}
      </ul>
      {missing.length > 0 && <p className="sc-note">Not found on: {missing.join(", ")}. Customers search there too.</p>}
    </figure>
  );
}
