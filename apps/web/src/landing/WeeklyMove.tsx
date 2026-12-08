import { useEffect, useId, useRef, useState } from "react";
import type { StreetReport, WeeklyMove as Move } from "@scout/contracts";
import { api, ScoutApiError } from "../lib/api";
import { speakSmart, stopSpeaking } from "../lib/voice";
import { moveReelEntry } from "../lib/move-reel";

/** The invented sample shop in the replay fixture. Offered only when the API runs on replay, and labelled so. */
const SAMPLE = "Masala & Co. Café, Indiranagar";

type State =
  | { kind: "idle" }
  | { kind: "loading"; query: string }
  | { kind: "error"; message: string }
  | { kind: "done"; report: StreetReport; move: Move };

const STEPS = ["Finding your shop on Google Maps", "Reading your street", "Reading what your customers write", "Checking who runs ads nearby"];

/**
 * "Iss hafte kya promote karein?" for anyone, signed out: one field, one answer, every line linked to where it came from.
 * The answer is the decision (what to promote and why); making the reel is the next step, in the app.
 */
export function WeeklyMove({ primary = false }: { primary?: boolean }) {
  const Heading = primary ? "h1" : "h2";
  const id = useId();
  const [text, setText] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const [replay, setReplay] = useState(false);
  const [step, setStep] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const result = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ctl = new AbortController();
    api.health(ctl.signal).then((h) => setReplay(h.mode === "replay")).catch(() => undefined);
    return () => ctl.abort();
  }, []);

  // While waiting, say what Scout is doing (honest order of the real calls), one line at a time.
  useEffect(() => {
    if (state.kind !== "loading") return;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 1400);
    return () => clearInterval(t);
  }, [state.kind]);

  useEffect(() => () => stopSpeaking(), []);

  const ask = async (q: string) => {
    const query = q.trim();
    if (query.length < 3) return;
    stopSpeaking();
    setSpeaking(false);
    setState({ kind: "loading", query });
    try {
      const { report, move } = await api.weeklyMove(query);
      setState({ kind: "done", report, move });
      requestAnimationFrame(() => result.current?.focus({ preventScroll: false }));
    } catch (e) {
      setState({ kind: "error", message: e instanceof ScoutApiError ? e.message : "Something went wrong. Try again in a moment." });
    }
  };

  const hear = (m: Move) => {
    if (speaking) {
      stopSpeaking();
      return setSpeaking(false);
    }
    setSpeaking(true);
    void speakSmart(m.spoken, "hi-IN", true, () => setSpeaking(false));
  };

  const done = state.kind === "done" ? state : null;

  return (
    <section className={`band move${primary ? " move-primary" : ""}`} id="this-week" aria-labelledby="move-h">
      <header className="move-head">
        <Heading id="move-h">
          <span>Iss hafte kya promote karein?</span>
          <em>Ask about your own shop.</em>
        </Heading>
        <p className="sec-lede">
          Scout reads your Google reviews, nearby shops and upcoming occasions to suggest what to promote and why. Try your own shop without signing in.
        </p>
      </header>

      <form
        className="move-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label htmlFor={id} className="sr-only">
          Your shop's Google Maps link, or its name and area
        </label>
        <input
          id={id}
          className="move-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Google Maps link, or shop name and area"
          autoComplete="off"
          enterKeyHint="go"
        />
        <button className={`btn ${done ? "btn-quiet" : "btn-primary"}`} disabled={state.kind === "loading" || text.trim().length < 3}>
          Ask Scout
        </button>
        {replay && (
          <p className="move-try">
            Try the sample:{" "}
            <button
              type="button"
              className="move-chip"
              onClick={() => {
                setText(SAMPLE);
                void ask(SAMPLE);
              }}
            >
              {SAMPLE}
            </button>{" "}
            <span className="move-label">invented shop, replay</span>
          </p>
        )}
      </form>

      <p className="move-entry"><a href="/app/sign-in">Prefer to talk? Start with Scout <span aria-hidden="true">→</span></a></p>
      <div className="move-status" aria-live="polite">
        {state.kind === "loading" && (
          <p className="move-loading">
            <span className="move-dot" aria-hidden /> {STEPS[step]}…
          </p>
        )}
        {state.kind === "error" && <p className="move-error">{state.message}</p>}
      </div>

      {done && (
        <div className="move-card" ref={result} tabIndex={-1} aria-labelledby="move-answer">
          <p className="move-meta">
            <span>{done.report.shop.title}</span>
            <span aria-hidden>·</span>
            <span>{done.report.search}</span>
            <span>· {done.report.reviewsRead} reviews read</span>
            {done.report.mode === "replay" && <span className="move-label">Replay: invented shop</span>}
          </p>

          {done.report.shop.address && <p className="move-address">{done.report.shop.address}{done.report.shop.rating && ` · ${done.report.shop.rating.value.toFixed(1)} / 5 (${done.report.shop.rating.count} ratings)`}</p>}
          {done.move.confidence === "thin" ? (
            <h3 id="move-answer" className="move-answer">
              <span>Pehle ek sawaal.</span>
              <em>{done.move.askOwner}</em>
            </h3>
          ) : (
            <h3 id="move-answer" className="move-answer">
              <span>Iss hafte:</span>
              <em>{done.move.promote.what}</em>
            </h3>
          )}

          {done.move.promote.basis === "customer_phrase" && done.move.promote.what !== done.move.promote.hook && (
            <p className="move-hook">
              Reel opens with your customers' words: <q>{done.move.promote.hook}</q>
            </p>
          )}

          <ol className="move-reasons">
            {done.move.reasons.map((r) => (
              <li key={r.kind + r.text}>
                <p>{r.text}</p>
                {r.evidence.length > 0 && (
                  <p className="move-ev">
                    {r.evidence.map((e, i) =>
                      e.url ? (
                        <a key={i} href={e.url} target="_blank" rel="noreferrer">
                          {e.label}
                        </a>
                      ) : (
                        <span key={i}>{e.label}</span>
                      ),
                    )}
                  </p>
                )}
              </li>
            ))}
          </ol>

          {done.move.avoid && (
            <p className="move-avoid">
              <b>Don't lead with this.</b> {done.move.avoid.text}
            </p>
          )}

          <div className="move-actions">
            {done.move.confidence !== "thin" && (
              <a className="btn btn-primary" href={moveReelEntry()}>
                Make this reel
              </a>
            )}
            <button type="button" className="btn btn-quiet" onClick={() => hear(done.move)} aria-pressed={speaking}>
              {speaking ? "Stop" : "Hear Scout say it"}
            </button>
            <span className={`move-conf is-${done.move.confidence}`} title={done.move.confidenceWhy}>
              {done.move.confidence === "strong" ? "Strong evidence" : done.move.confidence === "fair" ? "Fair evidence" : "Too little evidence"}
            </span>
          </div>

          <details className="move-street">
            <summary>
              Local peer sample: {done.report.rivals.length} {done.report.rivals.length === 1 ? "shop" : "shops"}
            </summary>
            {done.report.findings.filter(f => f.kind === "reviews" || f.kind === "rating").map(f => <p key={f.kind}>{f.text}</p>)}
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
                {[done.report.shop, ...done.report.rivals]
                  .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
                  .map((p) => (
                    <tr key={p.mapsUrl ?? p.title + (p.rank ?? "shop")} className={p === done.report.shop ? "is-you" : ""}>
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
              {done.report.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </section>
  );
}
