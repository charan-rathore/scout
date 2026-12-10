import { useEffect, useId, useRef, useState } from "react";
import type { StreetReport, WeeklyMove as Move } from "@scout/contracts";
import { api, ScoutApiError } from "../lib/api";
import { MoveCard } from "./MoveCard";
import { LiveMap } from "./LiveMap";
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
 * "Is hafte dukaan mein kya chalega?" for anyone, signed out: one field (name and area, an address, or a Maps link), one
 * answer, every line linked to where it came from. It is the free taste of Scout's research that brings owners to sign up.
 * The answer is the decision (what to promote and why); making the reel is the next step, in the app.
 */
export function WeeklyMove({ primary = false, inApp = false }: { primary?: boolean; inApp?: boolean }) {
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
    <section className={`band move${primary ? " move-primary" : ""}${inApp ? " move-in-app" : ""}`} id="this-week" aria-labelledby="move-h">
      <header className="move-head">
        {inApp ? (
          // In the workspace the bird above already asks; this is the same lookup as the home page, for any shop.
          <Heading id="move-h">
            <span>Look up any shop</span>
            <em>Name and area, address, or Google Maps link</em>
          </Heading>
        ) : (
          <Heading id="move-h">
            <span>Is hafte dukaan mein kya chalega?</span>
            <em>Scout batayega, aapki dukaan ke liye.</em>
          </Heading>
        )}
        {!inApp && <p className="sec-lede">
          Type your shop's name and area, or paste its Google Maps link. Scout reads what customers and nearby shops say,
          and tells you what to promote this week. Free, no sign-in.
        </p>}
      </header>

      <form
        className="move-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        <label htmlFor={id} className="sr-only">
          Your shop's name and area, its address, or its Google Maps link
        </label>
        <input
          id={id}
          className="move-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Shop name and area, or Maps link"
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

      {!inApp && <p className="move-entry"><a href="/app/sign-in">Prefer to talk? Start with Scout <span aria-hidden="true">→</span></a></p>}
      <div className="move-status" aria-live="polite">
        {state.kind === "loading" && (
          <p className="move-loading">
            <span className="move-dot" aria-hidden /> {STEPS[step]}…
          </p>
        )}
        {state.kind === "error" && <p className="move-error">{state.message}</p>}
      </div>

      {state.kind === "loading" && <LiveMap query={state.query} step={STEPS[step]} />}
      {done && <LiveMap query={done.report.shop.title} found={{ title: done.report.shop.title, address: done.report.shop.address, mapsUrl: done.report.shop.mapsUrl, rivals: done.report.rivals.map((r) => r.title) }} />}
      {done && <MoveCard report={done.report} move={done.move} reelHref={moveReelEntry()} cardRef={result} />}
    </section>
  );
}
