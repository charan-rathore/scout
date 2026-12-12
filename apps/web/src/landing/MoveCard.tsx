import { useEffect, useState, type Ref } from "react";
import type { StreetReport, WeeklyMove as Move } from "@scout/contracts";
import { speakSmart, stopSpeaking } from "../lib/voice";
import { Bilingual } from "../lib/Bilingual";
import { AnswerBox } from "../lib/AnswerBox";
import { median, reviewBars, shortCount } from "./street-viz";

/**
 * This week's move with its receipts: what to promote, why (each reason linked to where it came from), what not to lead with, and the
 * street it was read from. One card for both places it appears: the home page (signed out, by Maps link) and the workspace (signed in,
 * read from the move's Rewind revision), so the two can never show different answers for the same shop.
 *
 * `reelHref` is where "Make this reel" goes; leave it out and the button is not shown. `onClose` adds a quiet Close button.
 */
export function MoveCard({ report, move, reelHref, onClose, cardRef, onAnswer, answering }: { report: StreetReport; move: Move; reelHref?: string; onClose?: () => void; cardRef?: Ref<HTMLDivElement>; onAnswer?: (said: string) => void; answering?: boolean }) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => () => stopSpeaking(), []);

  const hear = () => {
    if (speaking) {
      stopSpeaking();
      return setSpeaking(false);
    }
    setSpeaking(true);
    void speakSmart(move.spoken, "hi-IN", true, () => setSpeaking(false));
  };

  // Three numbers the owner can say back to a customer: their stars, how far ahead they are, how crowded the street is.
  const bars = reviewBars(report);
  const me = bars.find((b) => b.self);
  const mid = median(bars.filter((b) => !b.self).map((b) => b.count));
  const stats = [
    report.shop.rating && { big: `${report.shop.rating.value.toFixed(1)}★`, en: `from ${shortCount(report.shop.rating.count)} ratings`, hi: `${shortCount(report.shop.rating.count)} रेटिंग से` },
    me && mid ? (me.count >= mid
      ? { big: `${me.count / mid >= 10 ? Math.round(me.count / mid) : Math.round((me.count / mid) * 10) / 10}×`, en: "reviews vs. a typical shop nearby", hi: "रिव्यू, आस-पास की आम दुकान से" }
      : { big: shortCount(Math.round(mid - me.count)), en: "reviews behind a typical shop nearby", hi: "रिव्यू कम, आस-पास की आम दुकान से" }) : null,
    report.rivals.length > 0 && { big: String(report.rivals.length), en: "similar shops nearby", hi: "मिलती-जुलती दुकानें पास में" },
  ].filter(Boolean) as Array<{ big: string; en: string; hi: string }>;

  return (
    <div className="move-card" ref={cardRef} tabIndex={-1} aria-labelledby="move-answer">
      <p className="move-meta">
        <span>{report.shop.title}</span>
        <span aria-hidden>·</span>
        <span>{report.search}</span>
        <span>· {report.reviewsRead} reviews read</span>
        {report.mode === "replay" && <span className="move-label">Replay: invented shop</span>}
      </p>

      {report.shop.address && <p className="move-address">{report.shop.address}{report.shop.rating && ` · ${report.shop.rating.value.toFixed(1)} / 5 (${report.shop.rating.count} ratings)`}</p>}
      <div className="move-top">
      <div className="move-top-main">
      {move.confidence === "thin" ? (
        <h3 id="move-answer" className="move-answer">
          <span>Pehle ek sawaal.</span>
          <em>{move.askOwner}</em>
        </h3>
      ) : (
        <h3 id="move-answer" className="move-answer">
          <span>Iss hafte:</span>
          <em>{move.promote.what}</em>
        </h3>
      )}
      </div>
      {stats.length > 0 && (
        <ul className="move-stats" aria-label="Your shop in numbers">
          {stats.map((x) => <li key={x.en}><b className="num">{x.big}</b><Bilingual en={x.en} hi={x.hi} as="small" /></li>)}
        </ul>
      )}
      </div>

      {/* Scout asked a question: the owner answers right here, typed or spoken, and their answer becomes the move. */}
      {move.askOwner && onAnswer && (
        <AnswerBox label="Your answer" placeholder="Kaju katli, namkeen… type or tap the mic" onAnswer={onAnswer} busy={answering} send="Use this" />
      )}

      {move.promote.basis === "customer_phrase" && move.promote.what !== move.promote.hook && (
        <p className="move-hook">
          Reel opens with your customers' words: <q>{move.promote.hook}</q>
        </p>
      )}

      {/* Plain words first, as Scout would say them; the analyst's detail and the links wait behind "See the proof". */}
      <ol className="move-reasons">
        {move.reasons.map((r) => (
          <li key={r.kind + r.text}>
            <p>{r.spoken || r.text}</p>
            {(r.evidence.length > 0 || (r.spoken && r.spoken !== r.text)) && (
              <details className="move-proof">
                <summary>See the proof</summary>
                {r.spoken && r.spoken !== r.text && <p className="move-proof-text">{r.text}</p>}
                {r.evidence.length > 0 && (
                  <p className="move-ev">
                    {r.evidence.map((e, i) =>
                      e.url ? (
                        <a key={i} href={e.url} target="_blank" rel="noreferrer">
                          {e.label?.trim() || (() => { try { return new URL(e.url).hostname.replace(/^www\./, ""); } catch { return "Source"; } })()}
                        </a>
                      ) : (
                        <span key={i}>{e.label}</span>
                      ),
                    )}
                  </p>
                )}
              </details>
            )}
          </li>
        ))}
      </ol>

      {move.avoid && /\p{L}{3}/u.test(move.avoid.spoken || move.avoid.text) && (
        <p className="move-avoid">
          <b>Don't lead with this.</b> {move.avoid.spoken || move.avoid.text}
        </p>
      )}

      <div className="move-actions">
        {move.confidence !== "thin" && reelHref && (
          <a className="btn btn-primary" href={reelHref}>
            Make this reel
          </a>
        )}
        <button type="button" className="btn btn-quiet" onClick={hear} aria-pressed={speaking}>
          {speaking ? "Stop" : "Hear Scout say it"}
        </button>
        <span className={`move-conf is-${move.confidence}`} title={move.confidenceWhy}>
          {move.confidence === "strong" ? "Strong evidence" : move.confidence === "fair" ? "Fair evidence" : "Too little evidence"}
        </span>
        {onClose && (
          <button type="button" className="text-link move-close" onClick={onClose}>
            Close
          </button>
        )}
      </div>

      <details className="move-street">
        <summary>
          Local peer sample: {report.rivals.length} {report.rivals.length === 1 ? "shop" : "shops"}
        </summary>
        {report.findings.filter((f) => f.kind === "reviews" || f.kind === "rating").map((f) => <p key={f.kind}>{f.text}</p>)}
        <table>
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">Shop</th>
              <th scope="col">Rating</th>
              <th scope="col">Reviews</th>
              <th scope="col">Meta ad name match</th>
            </tr>
          </thead>
          <tbody>
            {[report.shop, ...report.rivals]
              .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
              .map((p) => (
                <tr key={p.mapsUrl ?? p.title + (p.rank ?? "shop")} className={p === report.shop ? "is-you" : ""}>
                  <td>{p.rank ?? "–"}</td>
                  <td>{p.mapsUrl ? <a href={p.mapsUrl} target="_blank" rel="noreferrer">{p.title}</a> : p.title}</td>
                  <td>{p.rating ? p.rating.value.toFixed(1) : "–"}</td>
                  <td>{p.rating ? p.rating.count.toLocaleString("en-IN") : "–"}</td>
                  <td>{p.runsMetaAds === undefined ? "not checked" : p.runsMetaAds ? "found" : "not found"}</td>
                </tr>
              ))}
          </tbody>
        </table>
        <ul className="move-notes">
          {report.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}
