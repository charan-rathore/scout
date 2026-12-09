import { useEffect, useId, useRef, useState } from "react";
import type { StreetReport, WeeklyMove as Move } from "@scout/contracts";
import { api, ScoutApiError } from "../lib/api";
import { MoveCard } from "./MoveCard";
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

  const ask = async (q: string) => {
    const query = q.trim();
    if (query.length < 3) return;
    setState({ kind: "loading", query });
    try {
      const { report, move } = await api.weeklyMove(query);
      setState({ kind: "done", report, move });
      requestAnimationFrame(() => result.current?.focus({ preventScroll: false }));
    } catch (e) {
      setState({ kind: "error", message: e instanceof ScoutApiError ? e.message : "Something went wrong. Try again in a moment." });
    }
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

      {done && <MoveCard report={done.report} move={done.move} reelHref={moveReelEntry()} cardRef={result} />}
    </section>
  );
}
