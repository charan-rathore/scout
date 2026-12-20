import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import type { StreetReport } from "@scout/contracts";
import { prefetchSpeech, speakSmart, stopSpeaking, whenSpeechIdle } from "../lib/voice";
import { Bird } from "./Bird";
import type { AnalysisLens } from "./tour";
import { barWidth, customerView, median, offsetMetres, reviewBars, shortCount, showLang, type ShowLang } from "./street-viz";
import { SourceMark } from "./SourceMark";
import { sourceOf } from "./sources";
import "../styles/street-charts.css";

/**
 * The street report as an easy-to-scan analytical workspace: brief + walkthrough dock at the top, lens tabs to filter,
 * and wide structured rows for competition, customer voice, street footfall, and web presence.
 */
export function StreetCharts({
  report,
  mapSlot,
  lens: controlledLens,
  onLensChange,
}: {
  report: StreetReport;
  mapSlot?: ReactNode;
  lens?: AnalysisLens;
  onLensChange?: (next: AnalysisLens) => void;
}) {
  const lang = useShowLang();
  const [internalLens, setInternalLens] = useState<AnalysisLens>("all");
  const lens = controlledLens ?? internalLens;
  const setLens = (next: AnalysisLens) => {
    setInternalLens(next);
    onLensChange?.(next);
  };
  const [selectedRival, setSelectedRival] = useState<string | null>(null);

  const hasMap = !!mapSlot;
  const hasPlot =
    report.shop.lat !== undefined &&
    report.shop.lng !== undefined &&
    report.rivals.some((r) => r.lat !== undefined && r.lng !== undefined);
  const hasBars = reviewBars(report).length >= 2;
  const hasStars =
    [...report.rivals.filter((r) => r.rating && r.rating.count > 0), ...(report.shop.rating ? [report.shop] : [])].length >= 3;
  const hasComp = hasMap || hasPlot || hasBars || hasStars;
  const hasPhotos = !!report.web?.photos?.length;
  const hasDrivers = !!report.nearby?.drivers?.length;
  const hasNearby = !!(report.nearby && report.nearby.total > 0);
  const hasWeb = !!report.web;
  const hasStreet = hasDrivers || hasNearby || hasWeb;

  const lenses: Array<{ id: AnalysisLens; label: string }> = [
    { id: "all", label: lang === "hi" ? "सब कुछ" : "All insights" },
    { id: "competition", label: lang === "hi" ? "आस-पास की दुकानें" : "Competition" },
    { id: "customers", label: lang === "hi" ? "ग्राहकों की बात" : "Customers" },
    { id: "street", label: lang === "hi" ? "भीड़ और ऑनलाइन" : "Footfall & Web" },
  ];
  const showComp = lens === "all" || lens === "competition";
  const showCust = lens === "all" || lens === "customers";
  const showStreet = lens === "all" || lens === "street";

  return (
    <section className="sc" aria-label={lang === "hi" ? "आपकी गली का विश्लेषण" : "Your street analysis"}>
      <div className="sc-toolbar">
        <div className="sc-lenses" role="tablist" aria-label={lang === "hi" ? "विभाग चुनें" : "Filter analysis"}>
          {lenses.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={lens === item.id}
              className={`sc-lens-btn${lens === item.id ? " is-active" : ""}`}
              onClick={() => setLens(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="sc-toolbar-tip">
          {lang === "hi"
            ? "कोई बात साफ़ न हो? किसी कार्ड या शब्द पर टैप कर Scout से पूछें।"
            : "Tap any card or highlight text to ask Scout."}
        </p>
      </div>

      <div className="sc-sections">
        {showComp && (
          <div className="sc-tier sc-tier-comp">
            <header className="sc-tier-head">
              <b>{lang === "hi" ? "आस-पास की दुकानें और तुलना" : "Competition & ratings"}</b>
              <span>{lang === "hi" ? "नज़दीकी प्रतिद्वंद्वी, रिव्यू और स्टार रेटिंग" : "Nearby rivals, review volume, and star benchmarks"}</span>
            </header>
            {hasComp ? (
              <>
                {hasMap && (
                  <div className="sc-row sc-row-single">
                    <div className="sc-map-slot">{mapSlot}</div>
                  </div>
                )}
                {hasPlot && (
                  <div className="sc-row sc-row-single">
                    <StreetPlot
                      report={report}
                      lang={lang}
                      selected={selectedRival}
                      onSelect={setSelectedRival}
                    />
                  </div>
                )}
                {(hasBars || hasStars) && (
                  <div className={`sc-row ${hasBars && hasStars ? "sc-row-equal" : "sc-row-single"}`}>
                    {hasBars && (
                      <ReviewBars
                        report={report}
                        lang={lang}
                        selected={selectedRival}
                        onSelect={setSelectedRival}
                      />
                    )}
                    {hasStars && (
                      <RatingStrip
                        report={report}
                        lang={lang}
                        selected={selectedRival}
                        onSelect={setSelectedRival}
                      />
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="sc-card">
                <p className="sc-empty">{lang === "hi" ? "आस-पास की पर्याप्त दुकानें नहीं मिलीं।" : "Not enough nearby competitor listings found to compare."}</p>
              </div>
            )}
          </div>
        )}

        {showCust && (
          <div className="sc-tier sc-tier-cust">
            <header className="sc-tier-head">
              <b>{lang === "hi" ? "ग्राहकों की बात और तस्वीरें" : "Customers & real photos"}</b>
              <span>{lang === "hi" ? "रिव्यू के मुख्य विषय, असली उद्धरण और दुकान की फ़ोटो" : "Review themes, verbatim quotes, and verified online items"}</span>
            </header>
            <CustomerSays report={report} lang={lang} />
            {hasPhotos && <Photos photos={report.web!.photos!} lang={lang} />}
          </div>
        )}

        {showStreet && (
          <div className="sc-tier sc-tier-street">
            <header className="sc-tier-head">
              <b>{lang === "hi" ? "गली की भीड़ और ऑनलाइन मौजूदगी" : "Footfall & web presence"}</b>
              <span>{lang === "hi" ? "आस-पास के भीड़ वाले स्थान, गली की दुकानें और वेब लिंक" : "Passerby drivers, mapped street mix, and online coverage"}</span>
            </header>
            {hasStreet ? (
              <>
                {(hasDrivers || hasNearby) && (
                  <div className={`sc-row ${hasDrivers && hasNearby ? "sc-row-equal" : "sc-row-single"}`}>
                    {hasDrivers && <Passersby nearby={report.nearby!} lang={lang} />}
                    {hasNearby && <Nearby nearby={report.nearby!} lang={lang} />}
                  </div>
                )}
                {hasWeb && <OnTheWeb web={report.web!} lang={lang} />}
              </>
            ) : (
              <div className="sc-card">
                <p className="sc-empty">{lang === "hi" ? "आस-पास के मैप या वेब की जानकारी उपलब्ध नहीं है।" : "No street footfall or web presence data was returned for this lookup."}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** Setup shows a few of these cards beside its steps, and only the ones with something in them. */
export function StreetCards({ report, show }: { report: StreetReport; show: "customers" | "place" }) {
  const lang = useShowLang();
  const [selected, setSelected] = useState<string | null>(null);
  if (show === "place") {
    return <><StreetPlot report={report} lang={lang} selected={selected} onSelect={setSelected} compact />
      {!!report.web?.mentions.length && <OnTheWeb web={report.web} lang={lang} />}</>;
  }
  const said = customerView(report);
  return (
    <>
      {said.love.length + said.fix.length + said.catalogue.length > 0 && <CustomerSays report={report} lang={lang} />}
      <ReviewBars report={report} lang={lang} selected={selected} onSelect={setSelected} />
    </>
  );
}

/** The first two sentences: what the owner needs at a glance. The rest waits until they ask. */
export function summaryOf(text: string): { short: string; rest: boolean } {
  const parts = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?।])\s+/);
  return { short: parts.slice(0, 2).join(" "), rest: parts.length > 2 };
}

/** The first sentence, then the rest: a short first clip is ready in about a second, a whole story takes three. */
export function inTwoParts(text: string): string[] {
  const [first = "", ...rest] = text.split(/(?<=[.!?।])\s+/);
  return rest.length ? [first, rest.join(" ")] : [first];
}

/** Long enough to see the answer arrive, short enough that it feels like Scout telling you. */
export const AUTO_SPEAK_MS = 1200;

/** Scout tells the answer out loud by itself, after a beat, with the integrated 30 s walkthrough launcher and deck. */
export function ScoutSays({
  text,
  replay,
  cardRef,
  auto = false,
}: {
  text: string;
  replay?: boolean;
  cardRef?: Ref<HTMLDivElement>;
  /** Speak the answer on arrival only when the owner asked out loud. A typed search stays quiet. */
  auto?: boolean;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [open, setOpen] = useState(false);
  const { short, rest } = summaryOf(text);
  const said = useRef(false);
  const parts = inTwoParts(text);
  const sayFrom = (i: number) => {
    void speakSmart(parts[i]!, "hi-IN", true, (playedToEnd) => {
      if (playedToEnd && i + 1 < parts.length) sayFrom(i + 1);
      else setSpeaking(false);
    }).catch(() => setSpeaking(false));
  };
  const play = () => {
    said.current = true;
    setSpeaking(true);
    sayFrom(0);
  };
  const toggle = () => {
    if (speaking) {
      stopSpeaking();
      return setSpeaking(false);
    }
    play();
  };
  useEffect(() => {
    if (!text || !auto) return;
    for (const part of parts) prefetchSpeech(part, "hi-IN");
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
    <div className="sc-brief-dock">
      <div className={`sc-says${speaking ? " is-speaking" : said.current ? "" : " is-nudge"}`} ref={cardRef} tabIndex={-1}>
        <Bird size={52} tile={false} pose={speaking ? "stand" : "sit"} />
        <p className="sc-says-text" lang="hi">
          {replay && <span className="sc-says-mode" lang="en">Sample shop, replay</span>}
          {open ? text : short}
          {rest && (
            <button type="button" className="sc-says-more" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? "Kam dikhaiye" : "Aur bataiye"}
            </button>
          )}
        </p>
        <div className="sc-says-actions">
          <button type="button" className="btn btn-primary sc-says-btn" onClick={toggle} aria-pressed={speaking}>
            {speaking ? "Stop" : "Hear Scout"} <kbd>Space</kbd>
          </button>
        </div>
      </div>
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

/** The street from above: numbered radar markers paired with a scannable competitor table and summary KPIs. */
function StreetPlot({
  report,
  lang,
  selected,
  onSelect,
  compact = false,
}: {
  report: StreetReport;
  lang: ShowLang;
  selected: string | null;
  onSelect: (title: string | null) => void;
  compact?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const { shop } = report;
  if (shop.lat === undefined || shop.lng === undefined) return null;
  const pts = report.rivals
    .filter((r) => r.lat !== undefined && r.lng !== undefined)
    .map((r) => {
      const { dx, dy } = offsetMetres({ lat: shop.lat!, lng: shop.lng! }, { lat: r.lat!, lng: r.lng! });
      return { r, dx, dy, dist: Math.round(Math.hypot(dx, dy)) };
    });
  if (!pts.length) return null;
  const far = Math.max(250, ...pts.map((p) => p.dist));
  const ringStep = far > 1500 ? 1000 : far > 600 ? 500 : 250;
  // Fit the farthest shop near the viewBox edge so a tight cluster still spreads across the circle;
  // rings are drawn only where they land inside that edge.
  const S = 160 / far;
  const rings = Array.from({ length: Math.floor(far / ringStep) }, (_, i) => (i + 1) * ringStep);
  const sortedPts = [...pts].sort((a, b) => a.dist - b.dist);
  const ads = sortedPts.filter((p) => p.r.runsMetaAds);
  const closest = sortedPts[0]!;
  const within500 = sortedPts.filter((p) => p.dist <= 500).length;
  const listedPts = showAll ? sortedPts : sortedPts.slice(0, 6);
  const indexByTitle = new Map((compact ? [] : listedPts).map((p, idx) => [p.r.title, idx + 1]));
  const activePt = sortedPts.find((p) => p.r.title === selected);
  const toggleSelect = (title: string) => onSelect(selected === title ? null : title);
  const fmtDist = (d: number) => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${d} m`);

  return (
    <figure className="sc-card sc-plot" data-ask-card="plot">
      <figcaption>
        <div>
          <b>{lang === "hi" ? "आपके आस-पास कौन है" : "Who is around you"}</b>
          <span>
            {pts.length} {lang === "hi" ? "मिलती-जुलती दुकानें" : "similar shops"} ·{" "}
            {fmtDist(far)} {lang === "hi" ? "दायरे में" : "radius"}
          </span>
        </div>
        <div className="sc-legend" aria-hidden="true">
          <span><i className="leg-dot is-you" /> {lang === "hi" ? "आप" : "You"}</span>
          <span><i className="leg-dot is-rival" /> {lang === "hi" ? "आस-पास" : "Rival"}</span>
          {ads.length > 0 && <span><i className="leg-dot is-ads" /> Meta ads ({ads.length})</span>}
        </div>
      </figcaption>

      {!compact && <div className="sc-plot-kpis" aria-label={lang === "hi" ? "मुख्य आँकड़े" : "Street summary"}>
        <div className="sc-plot-kpi">
          <span>{lang === "hi" ? "सबसे नज़दीक" : "Closest rival"}</span>
          <b className="num">{fmtDist(closest.dist)}</b>
        </div>
        <div className="sc-plot-kpi">
          <span>{lang === "hi" ? "500 मी. के अंदर" : "Within 500 m"}</span>
          <b className="num">
            {within500} {lang === "hi" ? "दुकानें" : within500 === 1 ? "shop" : "shops"}
          </b>
        </div>
        <div className={`sc-plot-kpi${ads.length > 0 ? " is-ads" : ""}`}>
          <span>{lang === "hi" ? "Meta ads वाले" : "Running Meta ads"}</span>
          <b className="num">
            {ads.length} / {sortedPts.length}
          </b>
        </div>
      </div>}

      <div className={compact ? undefined : "sc-plot-split"}>
        <div className="sc-plot-canvas">
          <svg viewBox="-175 -175 350 350" role="img" aria-label={`${shop.title} at the centre with ${pts.length} similar shops around it`}>
            <line x1={-158} y1={0} x2={158} y2={0} className="sc-axis" />
            <line x1={0} y1={-158} x2={0} y2={158} className="sc-axis" />
            {rings.map((m) => (
              <g key={m}>
                <circle r={m * S} className="sc-ring" />
                <text y={-m * S - 4} className="sc-ring-label">{m >= 1000 ? `${m / 1000} km` : `${m} m`}</text>
              </g>
            ))}
            {sortedPts.map(({ r, dx, dy, dist }, i) => {
              const isSel = selected === r.title;
              const num = indexByTitle.get(r.title);
              const baseR = r.rating ? 5 + Math.min(5, Math.log10(r.rating.count + 1) * 1.4) : 5;
              const radius = num ? Math.max(8, baseR) : baseR;
              return (
                <g
                  key={r.title + i}
                  data-ask-key={r.title}
                  className={`sc-dot${r.runsMetaAds ? " is-ads" : ""}${isSel ? " is-selected" : ""}`}
                  transform={`translate(${dx * S} ${-dy * S})`}
                  style={{ animationDelay: `${i * 45}ms` }}
                  onMouseEnter={() => onSelect(r.title)}
                  onClick={() => toggleSelect(r.title)}
                >
                  <title>{`${num ? `#${num} ` : ""}${r.title}${r.rating ? ` · ★ ${r.rating.value.toFixed(1)} (${r.rating.count.toLocaleString("en-IN")})` : ""} · ${fmtDist(dist)}${r.runsMetaAds ? " · runs Meta ads" : ""}`}</title>
                  <circle r={15} className="sc-hit" />
                  {isSel && <circle r={radius + 5} className="sc-dot-halo" />}
                  <circle r={radius} className="sc-dot-core" />
                  {num && <text y={3} className="sc-dot-num">{num}</text>}
                </g>
              );
            })}
            <g className="sc-self" data-ask-key={shop.title} onClick={() => onSelect(null)}>
              <circle r={9} />
              <text y={23}>{shop.title.length > 22 ? `${shop.title.slice(0, 21)}…` : shop.title}</text>
            </g>
            {activePt && (
              <g
                className="sc-dot-callout"
                transform={`translate(${Math.max(-135, Math.min(135, activePt.dx * S))} ${-activePt.dy * S + (activePt.dy * S > 135 ? 22 : -18)})`}
              >
                <text>{activePt.r.title.length > 22 ? `${activePt.r.title.slice(0, 21)}…` : activePt.r.title}</text>
              </g>
            )}
          </svg>
        </div>

        {!compact && <div className="sc-plot-side">
          <div className="sc-rival-table-wrap">
            <table className="sc-rival-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{lang === "hi" ? "दुकान" : "Shop"}</th>
                  <th scope="col">{lang === "hi" ? "दूरी" : "Dist."}</th>
                  <th scope="col">{lang === "hi" ? "रेटिंग" : "Rating"}</th>
                  <th scope="col">{lang === "hi" ? "रिव्यू" : "Reviews"}</th>
                  <th scope="col">{lang === "hi" ? "विज्ञापन" : "Ads"}</th>
                </tr>
              </thead>
              <tbody>
                {listedPts.map(({ r, dist }, idx) => {
                  const isSel = selected === r.title;
                  return (
                    <tr
                      key={r.title + idx}
                      data-ask-key={r.title}
                      className={`${isSel ? "is-selected" : ""}`}
                      onMouseEnter={() => onSelect(r.title)}
                      onClick={() => toggleSelect(r.title)}
                    >
                      <td className="num"><span className={`sc-table-num${r.runsMetaAds ? " is-ads" : ""}`}>{idx + 1}</span></td>
                      <td className="sc-table-name" title={r.title}>{r.title}</td>
                      <td className="num">{fmtDist(dist)}</td>
                      <td className="num">{r.rating ? `★ ${r.rating.value.toFixed(1)}` : "–"}</td>
                      <td className="num">{r.rating ? shortCount(r.rating.count) : "–"}</td>
                      <td>
                        {r.runsMetaAds ? (
                          <span className="sc-ad-tag">Meta</span>
                        ) : (
                          <span className="sc-table-none">–</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sortedPts.length > 6 && (
            <button type="button" className="sc-rival-more" onClick={() => setShowAll((s) => !s)}>
              {showAll
                ? lang === "hi"
                  ? "कम दिखाएँ"
                  : "Show top 6"
                : lang === "hi"
                  ? `सभी ${sortedPts.length} दुकानें दिखाएँ`
                  : `Show all ${sortedPts.length} shops`}
            </button>
          )}
        </div>}
      </div>
      <p className="sc-note">
        {!compact && (lang === "hi" ? "नंबर मैप और तालिका दोनों से मेल खाते हैं · " : "Numbers match the radar dots and table rows · ")}
        {lang === "hi" ? "बड़ा गोला = ज़्यादा रिव्यू।" : "Bigger dot = more reviews."}
        {ads.length
          ? ` ${lang === "hi" ? "गुलाबी घेरा = Meta ads चलाते हैं।" : "Pink ring = runs Meta ads."}`
          : ""}
      </p>
    </figure>
  );
}

function ReviewBars({
  report,
  lang,
  selected,
  onSelect,
}: {
  report: StreetReport;
  lang: ShowLang;
  selected: string | null;
  onSelect: (title: string | null) => void;
}) {
  const bars = reviewBars(report);
  if (bars.length < 2) return null;
  const max = Math.max(...bars.map((b) => b.count));
  const mid = median(bars.filter((b) => !b.self).map((b) => b.count));
  const me = bars.find((b) => b.self);
  const adSet = new Set(report.rivals.filter((r) => r.runsMetaAds).map((r) => r.title));
  const ahead = me && mid !== undefined ? me.count >= mid : undefined;

  return (
    <figure className="sc-card sc-bars" data-ask-card="bars">
      <figcaption>
        <div>
          <b><SourceMark of="maps" />{lang === "hi" ? "Google रिव्यू" : "Google reviews"}</b>
          <span>
            {me && mid !== undefined
              ? ahead
                ? `${Math.round((me.count / Math.max(1, mid)) * 10) / 10}× ${lang === "hi" ? "बीच वाली दुकान से" : "the middle shop"}`
                : `${shortCount(Math.round(mid - me.count))} ${lang === "hi" ? "और चाहिए बीच की दुकान तक" : "to reach the middle shop"}`
              : lang === "hi"
                ? "आस-पास की दुकानें"
                : "Shops nearby"}
          </span>
        </div>
        {ahead !== undefined && (
          <span className={`sc-kpi-pill ${ahead ? "is-good" : "is-warn"}`}>
            {ahead ? (lang === "hi" ? "आगे हैं" : "Above median") : (lang === "hi" ? "पीछे हैं" : "Below median")}
          </span>
        )}
      </figcaption>

      <ol>
        {bars.map((b, i) => {
          const isSel = !b.self && selected === b.title;
          const hasAds = !b.self && adSet.has(b.title);
          return (
            <li
              key={b.title + i}
              data-ask-key={b.title}
              className={`${b.self ? "is-self" : ""}${isSel ? " is-selected" : ""}`}
              title={`${b.title}: ${b.count.toLocaleString("en-IN")} reviews`}
              onMouseEnter={() => {
                if (!b.self) onSelect(b.title);
              }}
              onClick={() => {
                if (!b.self) onSelect(selected === b.title ? null : b.title);
              }}
            >
              <span className="sc-bar-name">
                {b.self ? <em className="sc-you-tag">{lang === "hi" ? "आप" : "You"}</em> : b.title}
                {hasAds && <em className="sc-ad-tag">Ads</em>}
              </span>
              <span className="sc-bar-track">
                <i style={{ transform: `scaleX(${barWidth(b.count, max)})`, animationDelay: `${i * 45}ms` }} />
              </span>
              <span className="sc-bar-val">
                <b>{shortCount(b.count)}</b>
                {b.rating !== undefined && <small>★{b.rating.toFixed(1)}</small>}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="sc-note">
        {lang === "hi" ? "स्क्वेयर-रूट स्केल, ताकि छोटी दुकानें भी साफ दिखें।" : "Square-root scale so smaller shops stay visible."}
        {mid !== undefined ? ` · ${lang === "hi" ? "बीच की दुकान" : "Street median"}: ${shortCount(Math.round(mid))}` : ""}
      </p>
    </figure>
  );
}

function RatingStrip({
  report,
  lang,
  selected,
  onSelect,
}: {
  report: StreetReport;
  lang: ShowLang;
  selected: string | null;
  onSelect: (title: string | null) => void;
}) {
  const rated = [
    ...report.rivals.filter((r) => r.rating && r.rating.count > 0).map((r) => ({ r, self: false })),
    ...(report.shop.rating ? [{ r: report.shop, self: true }] : []),
  ];
  if (rated.length < 3) return null;
  const vals = rated.map(({ r }) => r.rating!.value);
  const lo = Math.min(3.5, Math.floor(Math.min(...vals) * 2) / 2);
  const x = (v: number) => Math.max(2, Math.min(98, ((v - lo) / (5 - lo)) * 100));
  const mid = median(rated.filter((p) => !p.self).map(({ r }) => r.rating!.value));
  const ticks = Array.from({ length: Math.round((5 - lo) * 2) + 1 }, (_, i) => lo + i / 2);
  const sorted = [...rated].sort((a, b) => b.r.rating!.value - a.r.rating!.value || b.r.rating!.count - a.r.rating!.count);
  const topRows = sorted.slice(0, 6);
  const meRow = sorted.find((x) => x.self);
  const visibleRows = meRow && !topRows.some((x) => x.self) ? [...topRows.slice(0, 5), meRow] : topRows;
  const me = report.shop.rating?.value;
  const up = me !== undefined && mid !== undefined ? me >= mid : undefined;

  return (
    <figure className="sc-card sc-stars" data-ask-card="stars">
      <figcaption>
        <div>
          <b>{lang === "hi" ? "स्टार रेटिंग" : "Star rating"}</b>
          <span>
            {me !== undefined && mid !== undefined
              ? `${lang === "hi" ? "आप" : "You"} ${me.toFixed(1)}★ · ${lang === "hi" ? "बीच की दुकान" : "median"} ${mid.toFixed(1)}★`
              : lang === "hi"
                ? "आस-पास की दुकानें"
                : "Shops nearby"}
          </span>
        </div>
        {up !== undefined && (
          <span className={`sc-kpi-pill ${up ? "is-good" : "is-warn"}`}>
            {up ? `+${(me! - mid!).toFixed(1)}★` : `${(me! - mid!).toFixed(1)}★`}
          </span>
        )}
      </figcaption>

      <div className="sc-strip">
        {ticks.map((t) => (
          <span key={t} className="sc-tick" style={{ left: `${x(t)}%` }}>
            {t.toFixed(1)}
          </span>
        ))}
        {mid !== undefined && (
          <span className="sc-mid" style={{ left: `${x(mid)}%` }} title={`Median: ${mid.toFixed(1)}`}>
            <em>{lang === "hi" ? "औसत" : "Median"} {mid.toFixed(1)}</em>
          </span>
        )}
        {rated.map(({ r, self }, i) => {
          const isSel = !self && selected === r.title;
          return (
            <span
              key={r.title + i}
              data-ask-key={r.title}
              className={`sc-star${self ? " is-self" : ""}${isSel ? " is-selected" : ""}`}
              style={{ left: `${x(r.rating!.value)}%`, top: self ? "46%" : `${34 + ((i * 29) % 36)}%` }}
              title={`${self ? "You" : r.title}: ★ ${r.rating!.value.toFixed(1)}`}
              onMouseEnter={() => {
                if (!self) onSelect(r.title);
              }}
              onClick={() => {
                if (!self) onSelect(selected === r.title ? null : r.title);
              }}
            >
              {self && <em>{r.rating!.value.toFixed(1)}★</em>}
            </span>
          );
        })}
      </div>

      <ol className="sc-star-list" aria-label={lang === "hi" ? "रेटिंग सूची" : "Rating comparison"}>
        {visibleRows.map(({ r, self }) => {
          const rank = sorted.findIndex((s) => s.r.title === r.title && s.self === self) + 1;
          const isSel = !self && selected === r.title;
          const diff = mid !== undefined ? r.rating!.value - mid : undefined;
          const pct = Math.max(8, Math.min(100, ((r.rating!.value - lo) / (5 - lo)) * 100));
          return (
            <li
              key={r.title + (self ? "-self" : "")}
              data-ask-key={r.title}
              className={`${self ? "is-self" : ""}${isSel ? " is-selected" : ""}`}
              onMouseEnter={() => {
                if (!self) onSelect(r.title);
              }}
              onClick={() => onSelect(self ? null : selected === r.title ? null : r.title)}
            >
              <span className="sc-star-rank num">#{rank}</span>
              <span className="sc-star-name">
                {self ? <em className="sc-you-tag">{lang === "hi" ? "आप" : "You"}</em> : r.title}
              </span>
              <span className="sc-star-meter" aria-hidden="true">
                <i style={{ transform: `scaleX(${pct / 100})` }} />
              </span>
              <span className="sc-star-score num">
                <b>{r.rating!.value.toFixed(1)}★</b>
                {diff !== undefined && (
                  <small className={diff >= 0 ? "is-up" : "is-down"}>
                    {diff >= 0 ? `+${diff.toFixed(1)}` : diff.toFixed(1)}
                  </small>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="sc-note">
        {lang === "hi"
          ? `${rated.length} दुकानों की रेटिंग, सबसे ऊपर से नीचे के क्रम में।`
          : `Ranked across ${rated.length} rated shops nearby${mid !== undefined ? ` · Street median: ${mid.toFixed(1)}★` : ""}.`}
      </p>
    </figure>
  );
}

const KIND_LABEL = { own: "Your site", listing: "Listing", social: "Social", news: "News", other: "Mention" } as const;

/** Where the shop is found beyond Google Maps: found tiles + prominent missing platform gaps. */
function OnTheWeb({ web, lang }: { web: NonNullable<StreetReport["web"]>; lang: ShowLang }) {
  const missing = ["zomato.com", "swiggy.com", "justdial.com", "instagram.com"].filter((s) => !web.mentions.some((m) => m.site === s));
  return (
    <figure className="sc-card sc-web" data-ask-card="web">
      <figcaption>
        <div>
          <b>{lang === "hi" ? "ऑनलाइन मौजूदगी" : "On the web"}</b>
          <span>
            {web.mentions.length} {lang === "hi" ? "जगह आपका नाम" : "pages name you"} · via {web.source}
          </span>
        </div>
        {missing.length > 0 && (
          <span className="sc-kpi-pill is-warn">
            {missing.length} {lang === "hi" ? "जगह गायब" : "gaps found"}
          </span>
        )}
      </figcaption>
      {web.site?.description && <p className="sc-web-own">“{web.site.description}”</p>}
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
      {missing.length > 0 && (
        <div className="sc-web-missing">
          <span className="sc-missing-label">{lang === "hi" ? "यहाँ नहीं मिले (ग्राहक यहाँ भी ढूँढते हैं):" : "Missing from:"}</span>
          <div className="sc-missing-chips">
            {missing.map((site) => (
              <span key={site} className="sc-missing-chip">{site}</span>
            ))}
          </div>
        </div>
      )}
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
  en: {
    title: "What your customers are telling you",
    sub: (n: number) => `from ${n} recent reviews`,
    all: "All feedback",
    love: "Praised",
    loveDo: "Highlight in your reel",
    fix: "Complaints",
    fixDo: "Fix before paying for ads",
    pickHint: "Select a topic to read the review",
    stock: "Items listed online",
    stockDo: "Verify price and availability before promoting",
    noItems: "No online menu or product listings found.",
    none: "Not enough written reviews yet. Invite customers to leave honest feedback.",
    inReviews: (n: number) => `${n} reviews`,
    listed: "listing",
    menu: "menu",
    quoteSource: "Google review excerpt",
    photos: "Real photos of your shop",
    photosSub: "Posted online by customers and listings. Not made by AI.",
  },
  hi: {
    title: "आपके ग्राहक क्या कह रहे हैं",
    sub: (n: number) => `${n} नए रिव्यू से`,
    all: "सभी बातें",
    love: "तारीफ़",
    loveDo: "रील में यही दिखाइए",
    fix: "शिकायत",
    fixDo: "विज्ञापन से पहले ठीक कीजिए",
    pickHint: "रिव्यू पढ़ने के लिए किसी विषय को चुनें",
    stock: "ऑनलाइन लिस्ट में दिखे आइटम",
    stockDo: "प्रचार से पहले दाम और उपलब्धता की पुष्टि करें",
    noItems: "कोई ऑनलाइन मेन्यू या प्रोडक्ट लिस्ट नहीं मिली।",
    none: "अभी लिखे हुए रिव्यू कम हैं। ग्राहकों से अपनी सच्ची राय लिखने को कहें।",
    inReviews: (n: number) => `${n} रिव्यू`,
    listed: "लिस्टिंग",
    menu: "मेन्यू",
    quoteSource: "Google रिव्यू से अंश",
    photos: "आपकी दुकान की असली तस्वीरें",
    photosSub: "ग्राहकों और लिस्टिंग ने ऑनलाइन डालीं। AI से नहीं बनीं।",
  },
} as const;

/** Production-grade review theme breakdown: sentiment ratio, interactive theme rows with frequency bars, verbatim evidence spotlight, and a clean verified-items strip. */
function CustomerSays({ report, lang }: { report: StreetReport; lang: ShowLang }) {
  const t = T[lang];
  const v = customerView(report);
  const ratingByPhrase = new Map(report.phrases.map((p) => [p.phrase, p.meanRating]));

  const themes = [
    ...v.love.map((p) => ({ ...p, kind: "love" as const, rating: ratingByPhrase.get(p.phrase) })),
    ...v.fix.map((p) => ({ ...p, kind: "fix" as const, rating: ratingByPhrase.get(p.phrase) })),
  ].sort((a, b) => b.reviews - a.reviews);

  const [filter, setFilter] = useState<"all" | "love" | "fix">("all");
  const [activeKey, setActiveKey] = useState<string | null>(() => themes[0]?.phrase ?? null);

  const filtered = filter === "all" ? themes : themes.filter((item) => item.kind === filter);
  const selected = filtered.find((item) => item.phrase === activeKey) ?? filtered[0] ?? null;
  const maxCount = Math.max(1, ...themes.map((item) => item.reviews));

  const loveMentions = v.love.reduce((sum, p) => sum + p.reviews, 0);
  const fixMentions = v.fix.reduce((sum, p) => sum + p.reviews, 0);
  const totalMentions = loveMentions + fixMentions;
  const empty = !themes.length && !v.catalogue.length;

  return (
    <figure className="sc-card sc-cust" data-ask-card="words" lang={lang === "hi" ? "hi" : "en"}>
      <figcaption>
        <div>
          <b>{t.title}</b>
          <span>{t.sub(report.reviewsRead)}</span>
        </div>
        {totalMentions > 0 && (
          <div className="sc-sentiment-summary" aria-label="Sentiment ratio">
            <div className="sc-sentiment-counts">
              {v.love.length > 0 && (
                <span className="sc-sent-stat is-love">
                  <i aria-hidden="true" /> {loveMentions} {t.love.toLowerCase()}
                </span>
              )}
              {v.fix.length > 0 && (
                <span className="sc-sent-stat is-fix">
                  <i aria-hidden="true" /> {fixMentions} {t.fix.toLowerCase()}
                </span>
              )}
            </div>
            <div className="sc-sentiment-meter" aria-hidden="true">
              <span className="is-love" style={{ width: `${(loveMentions / totalMentions) * 100}%` }} />
              <span className="is-fix" style={{ width: `${(fixMentions / totalMentions) * 100}%` }} />
            </div>
          </div>
        )}
      </figcaption>

      {empty ? (
        <p className="sc-empty">{t.none}</p>
      ) : (
        <>
          {themes.length > 0 ? (
            <>
              {v.love.length > 0 && v.fix.length > 0 && (
                <div className="sc-voice-bar-row">
                  <div className="sc-voice-tabs" role="tablist" aria-label="Filter feedback">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={filter === "all"}
                      className={filter === "all" ? "is-on" : ""}
                      onClick={() => setFilter("all")}
                    >
                      {t.all} <span className="num">{themes.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={filter === "love"}
                      className={filter === "love" ? "is-on" : ""}
                      onClick={() => setFilter("love")}
                    >
                      {t.love} <span className="num">{v.love.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={filter === "fix"}
                      className={filter === "fix" ? "is-on" : ""}
                      onClick={() => setFilter("fix")}
                    >
                      {t.fix} <span className="num">{v.fix.length}</span>
                    </button>
                  </div>
                  <span className="sc-voice-hint">{t.pickHint}</span>
                </div>
              )}

              <div className="sc-voice-shell">
                <ul className="sc-voice-list">
                  {filtered.map((p) => {
                    const isActive = selected?.phrase === p.phrase;
                    return (
                      <li
                        key={p.phrase}
                        data-ask-key={p.phrase}
                        className={`sc-voice-row is-${p.kind}${isActive ? " is-active" : ""}`}
                        onMouseEnter={() => setActiveKey(p.phrase)}
                        onClick={() => setActiveKey(p.phrase)}
                      >
                        <div className="sc-voice-row-head">
                          <span className={`sc-tone-tag is-${p.kind}`}>
                            {p.kind === "love" ? t.love : t.fix}
                          </span>
                          <b className="sc-voice-phrase">{p.phrase}</b>
                          <span className="sc-voice-count num">{t.inReviews(p.reviews)}</span>
                        </div>
                        <div className="sc-voice-bar" aria-hidden="true">
                          <i style={{ transform: `scaleX(${Math.max(0.12, p.reviews / maxCount)})` }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {selected && (
                  <aside className={`sc-voice-detail is-${selected.kind}`} aria-live="polite">
                    <div className="sc-detail-top">
                      <span className={`sc-tone-tag is-${selected.kind}`}>
                        {selected.kind === "love" ? t.loveDo : t.fixDo}
                      </span>
                      <span className="sc-detail-meta num">
                        {t.inReviews(selected.reviews)}
                        {selected.rating !== undefined ? ` · ★ ${selected.rating.toFixed(1)}` : ""}
                      </span>
                    </div>
                    <h4 className="sc-detail-title">{selected.phrase}</h4>
                    {selected.example ? (
                      <blockquote className="sc-detail-quote">“{selected.example}”</blockquote>
                    ) : null}
                    <p className="sc-detail-foot">{t.quoteSource}</p>
                  </aside>
                )}
              </div>
            </>
          ) : (
            <p className="sc-empty">{t.none}</p>
          )}

          <div className="sc-catalog-strip">
            <div className="sc-catalog-head">
              <b>{t.stock}</b>
              <span>{v.catalogue.length ? t.stockDo : t.noItems}</span>
            </div>
            {v.catalogue.length > 0 && (
              <ul className="sc-catalog-items">
                {v.catalogue.map((x) => (
                  <li key={x.item} data-ask-key={x.item}>
                    <b>{x.item}</b>
                    <small className="num">
                      {x.source === "menu" ? `${x.price ? `${x.price} · ` : ""}${t.menu}` : t.listed}
                    </small>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </figure>
  );
}

/** Real photos of the shop found on the web, each credited to where it was posted. */
function Photos({ photos, lang }: { photos: NonNullable<NonNullable<StreetReport["web"]>["photos"]>; lang: ShowLang }) {
  const t = T[lang];
  return (
    <figure className="sc-card sc-photos" data-ask-card="web">
      <figcaption>
        <div>
          <b>{t.photos}</b>
          <span>{t.photosSub}</span>
        </div>
      </figcaption>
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

/** What brings people past the shop, from OpenStreetMap, and what each means for the owner's day. */
function Passersby({ nearby, lang }: { nearby: NonNullable<StreetReport["nearby"]>; lang: ShowLang }) {
  const drivers = nearby.drivers ?? [];
  return (
    <figure className="sc-card sc-pass" data-ask-card="drivers">
      <figcaption>
        <div>
          <b>{lang === "hi" ? "आपके आगे से कौन गुज़रता है" : "Who walks past your shop"}</b>
          <span>{lang === "hi" ? `${nearby.radiusM} मीटर में, OpenStreetMap से` : `within ${nearby.radiusM} m · OpenStreetMap`}</span>
        </div>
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
      <p className="sc-note">{lang === "hi" ? "ये मैप पर दर्ज जगहें हैं; भीड़ का पैटर्न है, गिनती नहीं।" : "Mapped places only: a pattern of who passes, not a headcount."} <a href={nearby.url} target="_blank" rel="noreferrer">OpenStreetMap</a></p>
    </figure>
  );
}

function Nearby({ nearby, lang }: { nearby: NonNullable<StreetReport["nearby"]>; lang: ShowLang }) {
  const max = Math.max(...nearby.counts.map((c) => c.count));
  return (
    <figure className="sc-card sc-bars sc-nearby">
      <figcaption>
        <div>
          <b>{lang === "hi" ? `${nearby.radiusM} मीटर में सारी दुकानें` : `The whole street, ${nearby.radiusM} m around you`}</b>
          <span>{nearby.total} {lang === "hi" ? "दुकानें, OpenStreetMap से" : "mapped on OpenStreetMap"}</span>
        </div>
      </figcaption>
      <ol>
        {nearby.counts.slice(0, 8).map((c, i) => (
          <li key={c.kind}>
            <span className="sc-bar-name">{c.label}</span>
            <span className="sc-bar-track"><i style={{ transform: `scaleX(${c.count / max})`, animationDelay: `${i * 45}ms` }} /></span>
            <span className="sc-bar-val"><b>{c.count}</b></span>
          </li>
        ))}
      </ol>
      <p className="sc-note">{lang === "hi" ? "कम दिखें तो इसका मतलब है कम मैप हुईं, कम दुकानें नहीं।" : "Mapped by volunteers: a low count means few mapped, not few shops."} <a href={nearby.url} target="_blank" rel="noreferrer">OpenStreetMap</a></p>
    </figure>
  );
}
