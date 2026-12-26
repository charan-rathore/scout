import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { StreetReport, WeeklyMove as Move } from "@scout/contracts";
import { api, ScoutApiError, weeklyMoveLive } from "../lib/api";
import { withOwnerAnswer } from "@scout/onboarding/owner-answer";
import { MoveCard } from "./MoveCard";
import { Coach, coachSeen } from "../lib/coach";
import { tourFor } from "./tour";
import { MadeFor } from "./Sections";
import { Journey, journeyAt } from "./Journey";
import { CallMe } from "./CallMe";
import { speakSmart, stopSpeaking, whenSpeechIdle } from "../lib/voice";
import { createSpeechQueue } from "../lib/speech-queue";
import { FOUND_SAID, HEARD_CUSTOMERS_SAID, HERO_LANGS, streetOf, type HeroLang } from "./hero-talk";

import { LiveMap } from "./LiveMap";
import { moveReelEntry } from "../lib/move-reel";
import { ScoutThinking } from "./ScoutThinking";
import { HeroAsk } from "./HeroAsk";
import { AskScout } from "./AskScout";
import { MapsGuide } from "./MapsGuide";
import { showLang } from "./street-viz";
import { ScoutSays, StreetCharts } from "./StreetCharts";
import { applyStep, emptyProgress, type Progress } from "./street-viz";
import { lookupRecovery, retryMoveWhenOnline, savedMoveFor } from "./weekly-move-recovery";
import { ageOf, recall, remember } from "./shop-memory";

/** The invented sample shop in the replay fixture. Offered only when the API runs on replay, and labelled so. */
const SAMPLE = "Masala & Co. Café, Indiranagar";
/** The last answer, kept on this phone so a weak signal still shows something useful (it is public listing data). */
const LAST_KEY = "scout.lastMove";
type Saved = { query: string; at: number; report: StreetReport; move: Move };
const saveLast = (v: Saved) => { try { localStorage.setItem(LAST_KEY, JSON.stringify(v)); } catch { /* storage full or off */ } };
const loadLast = (): Saved | null => { try { const v = localStorage.getItem(LAST_KEY); return v ? (JSON.parse(v) as Saved) : null; } catch { return null; } };
/** One short line, said out loud in a shop: "What will sell this week? Ask Scout." */
const HERO_LINE = "Grow your shop. Start with your street.";

type State =
  | { kind: "idle" }
  | { kind: "loading"; query: string }
  | { kind: "error"; message: string }
  | { kind: "done"; report: StreetReport; move: Move; original?: Move; savedAt?: number; query?: string; rememberedAt?: number };


/**
 * "Is hafte dukaan mein kya chalega?" for anyone, signed out: one field (name and area, an address, or a Maps link), one
 * answer, every line linked to where it came from. It is the free taste of Scout's research that brings owners to sign up.
 * The answer is the decision (what to promote and why); making the reel is the next step, in the app.
 */
export function WeeklyMove({ primary = false, aside }: { primary?: boolean; /** what stands beside the hero on a wide screen, and under the answer on a phone */ aside?: ReactNode }) {
  const Heading = primary ? "h1" : "h2";
  const id = useId();
  const [text, setDraft] = useState("");
  const root = useRef<HTMLElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  // Failed lookups in a row. Scout offers the location finder after one and opens the Maps-link guide after two:
  // help appears when the owner is struggling, not before.
  const [struggle, setStruggle] = useState(0);
  // Nudge only after a quiet moment, so the page doesn't talk over someone already reading or typing.
  const [idleNudge, setIdleNudge] = useState(false);
  useEffect(() => {
    // Once per browser, like the first-answer coach: a returning owner is not rung again.
    if (!primary || coachSeen("hero-start")) return;
    // A visitor reading a case has already found their way. Never pull them back to the hero.
    const timer = setTimeout(() => {
      const field = root.current?.querySelector<HTMLInputElement>(".hero-ask.is-idle input");
      const box = field?.getBoundingClientRect();
      if (!box || box.top < 88 || box.bottom > innerHeight || document.hidden || document.activeElement !== document.body) return;
      setIdleNudge(true);
    }, 20_000);
    const dismiss = () => clearTimeout(timer);
    const evs = ["pointerdown", "scroll", "keydown", "touchstart", "focusin"] as const;
    evs.forEach(e => window.addEventListener(e, dismiss, { passive: true, once: true }));
    return () => { dismiss(); evs.forEach(e => window.removeEventListener(e, dismiss)); };
  }, [primary]);
  const [replay, setReplay] = useState(false);
  const [callOn, setCallOn] = useState(false);
  const [progress, setProgress] = useState<Progress>(emptyProgress);
  const result = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const failure = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.kind === "loading") {
      live.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start" });
    } else if (state.kind === "error") {
      failure.current?.focus({ preventScroll: true });
      failure.current?.scrollIntoView({ behavior: "instant", block: "center" });
    }
  }, [state.kind]);
  const answerRoot = useRef<HTMLDivElement>(null);
  const run = useRef<AbortController | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    api.health(ctl.signal).then((h) => { setReplay(h.mode === "replay"); setCallOn(h.moveCall === "on"); }).catch(() => undefined);
    return () => ctl.abort();
  }, []);

  const announcements = useRef(createSpeechQueue(whenSpeechIdle));
  useEffect(() => {
    const queue = announcements.current;
    return () => { run.current?.abort(); queue.clear(); };
  }, []);

  // Scout speaks up mid-lookup only after a spoken question: once when the shop is found, once when customers' words are in
  const voiceLang = useRef<HeroLang | null>(null);
  const spoke = useRef({ shop: false, words: false });
  useEffect(() => {
    const L = voiceLang.current;
    if (!L || state.kind !== "loading") return;
    const speakIn = HERO_LANGS.find((x) => x.id === L)!.speak;
    if (progress.shop && !spoke.current.shop) {
      spoke.current.shop = true;
      announcements.current.add(() => void speakSmart(FOUND_SAID[L](progress.shop!.title, streetOf(progress.shop!.address)), speakIn, true).catch(() => {}));
    }
    if (progress.phrases[0] && spoke.current.shop && !spoke.current.words) {
      spoke.current.words = true;
      announcements.current.add(() => void speakSmart(HEARD_CUSTOMERS_SAID[L](progress.phrases[0]!), speakIn, true).catch(() => {}));
    }
  }, [progress, state.kind]);

  const invalidate = () => {
    run.current?.abort();
    run.current = null;
    announcements.current.clear();
    setCoachOn(false);
  };
  const cancelLookup = () => {
    invalidate();
    if (voiceLang.current) stopSpeaking();
    voiceLang.current = null;
    setProgress(emptyProgress());
    setState({ kind: "idle" });
  };
  const setText = (value: string) => {
    if (value !== text && (run.current || state.kind !== "idle")) cancelLookup();
    setDraft(value);
  };
  const returnToField = () => {
    cancelLookup();
    root.current?.querySelector<HTMLInputElement>(".move-input")?.focus();
  };
  // Apply to the displayed report only. The public shop cache must never contain the owner's words.
  const answerOwner = (said: string) => {
    if (state.kind !== "done") return false;
    const original = state.original ?? state.move;
    const move = withOwnerAnswer(original, said);
    if (move === original) return false;
    invalidate();
    stopSpeaking();
    setState({ ...state, original, move });
    return true;
  };

  const ask = async (q: string, o?: { voice?: HeroLang; fresh?: boolean }) => {
    const query = q.trim();
    if (query.length < 3) return;
    invalidate();
    voiceLang.current = o?.voice ?? null;
    const ctl = new AbortController();
    run.current = ctl;
    const known = o?.fresh ? null : recall<StreetReport, Move>(query);
    if (known) {
      setState({ kind: "done", report: known.report, move: known.move, query, rememberedAt: known.at });
      setStruggle(0);
      requestAnimationFrame(() => { if (!ctl.signal.aborted) result.current?.scrollIntoView({ block: "start" }); });
      return;
    }
    spoke.current = { shop: false, words: false };
    setProgress(emptyProgress());
    setState({ kind: "loading", query });
    try {
      // Each real step arrives as it happens (the shop, the street, the reviews, the ad checks).
      const { report, move } = await weeklyMoveLive(query, (e) => setProgress((p) => applyStep(p, e)), ctl.signal);
      if (ctl.signal.aborted) return;
      announcements.current.clear(); // a "still looking" line has no place once the answer is in
      saveLast({ query, at: Date.now(), report, move });
      remember({ query, at: Date.now(), report, move });
      setState({ kind: "done", report, move, query });
      setStruggle(0);
      // Land on what Scout is about to say, with its Stop button. Focus without scrolling, then scroll deliberately:
      // focus() ignores scroll-margin, so on a phone the card ended up under the sticky header.
      requestAnimationFrame(() => {
        if (ctl.signal.aborted) return;
        result.current?.focus({ preventScroll: true });
        result.current?.scrollIntoView({ block: "start" });
      });
    } catch (e) {
      if (ctl.signal.aborted || (e as Error).name === "AbortError") return;
      // No signal: show the last answer from this phone, and ask again by itself when the signal is back.
      const offline = !navigator.onLine || (e instanceof ScoutApiError && e.status === 0);
      const last = offline ? savedMoveFor(loadLast(), query) : null;
      if (offline) retryMoveWhenOnline(window, ctl.signal, () => void ask(query, o));
      if (last) return setState({ kind: "done", report: last.report, move: last.move, savedAt: last.at });
      setState({ kind: "error", message: e instanceof ScoutApiError && e.message ? e.message : "Something went wrong. Try again in a moment." });
      announcements.current.clear();
      const language = voiceLang.current;
      const recovery = lookupRecovery(e instanceof ScoutApiError ? e.code : undefined, language, struggle);
      setStruggle(recovery.attempts);
      if (recovery.speech) {
        void speakSmart(recovery.speech, language === "english" ? "en-IN" : "hi-IN", true).catch(() => {});
      }
    }
  };

  const done = state.kind === "done" ? state : null;
  // the first answer in this browser: once Scout has finished saying it, walk the owner to the next step
  const [coachOn, setCoachOn] = useState(false);
  const [tourRun, setTourRun] = useState(0);
  const replayTour = () => { setTourRun((n) => n + 1); setCoachOn(true); };
  // The walkthrough is offered, never pushed: once Scout has finished speaking, the "walk me through it" button glows.
  // It opens only when the owner taps it, so Scout steps in when someone wants help, not before.
  const [offerTour, setOfferTour] = useState(false);
  useEffect(() => {
    if (!done) return;
    setOfferTour(false);
    let cancel = () => {};
    // after Scout has started on the answer (ScoutSays), so the glow waits for it to finish
    const t = setTimeout(() => { cancel = whenSpeechIdle(() => setOfferTour(!coachSeen("first-answer"))); }, 2500);
    return () => { clearTimeout(t); cancel(); };
  }, [done]);

  return (
    <section ref={root} className={`band move${primary ? " move-primary" : ""}`} id="this-week" aria-labelledby="move-h">
      <div className="move-hero-copy">
      {primary && <div className="hero-badge"><MadeFor compact /></div>}
      <header className="move-head">
        <Heading id="move-h" className="move-one-line" aria-label={HERO_LINE}>Grow your shop. <em>Start with your street.</em></Heading>
        <p className="sec-lede">Say what you sell. Scout checks what people nearby love, and hands you a reel to post.</p>
      </header>

      {primary ? (
        <HeroAsk text={text} setText={setText} onAsk={(q, o) => void ask(q, o)} busy={state.kind === "loading"} struggle={struggle} example={replay ? SAMPLE : undefined} />
      ) : (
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
          placeholder="Your shop’s name and area, or its Google Maps link"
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
              disabled={state.kind === "loading"}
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
      )}
      </div>

      <div className="move-results">
      <div className="move-status" aria-live="polite">
        {state.kind === "error" && <p ref={failure} tabIndex={-1} className="move-error">{state.message}</p>}
        {done?.rememberedAt && done.query && (
          <p className="move-remembered">
            {showLang() === "hi" ? `यह जवाब ${ageOf(done.rememberedAt).hi} की खोज से है।` : `From your search ${ageOf(done.rememberedAt).en}.`}{" "}
            <button type="button" className="link-btn" onClick={() => void ask(done.query!, { fresh: true })}>
              {showLang() === "hi" ? "फिर से देखिए" : "Look again"}
            </button>
          </p>
        )}
        {done?.savedAt && (
          <p className="move-offline" role="status">
            Internet kamzor hai. Pichli baar ka jawab dikha raha hoon ({new Date(done.savedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}). Signal aate hi Scout khud dobara poochhega.
          </p>
        )}
        {/* Maps could not find it: perhaps it is not on Google yet. Show how to add it, or how to get its link. */}
        {state.kind === "error" && struggle >= 2 && /google maps|maps link/i.test(state.message) && <MapsGuide lang={showLang()} start="add" speak={false} onClose={() => setState({ kind: "idle" })} />}
      </div>

      {state.kind !== "idle" && (
        <Journey
          at={journeyAt({ kind: state.kind, foundShop: !!progress.shop })}
          lang={showLang()}
          next={state.kind === "done" && !state.original && state.move.confidence !== "thin"
            ? { label: showLang() === "hi" ? "Is par reel banwaiye" : "Make the reel for this", href: moveReelEntry() }
            : state.kind === "error"
              ? { label: showLang() === "hi" ? "Dobara likhiye" : "Try again", onClick: returnToField }
              : undefined}
        />
      )}
      {/* A first-time visitor who hasn't started after a few seconds: Scout rings the box and the location button, once. */}
      {idleNudge && state.kind === "idle" && !text.trim() && primary && (
        <Coach id="hero-start" voice={false} lang={showLang()} onDone={() => setIdleNudge(false)} steps={[
          { sel: ".ha-row input", say: { hi: "Yahan dukaan ka naam aur area likhiye. Ya Scout pe tap karke bol dijiye.", en: "Type your shop's name and area here, or tap me and just say it." } },
          { sel: ".ha-here", say: { hi: "Abhi dukaan pe hain? Yeh dabaiye, main location se dhoondh leta hoon.", en: "At the shop right now? Tap this and I'll find it from your location." } },
        ]} />
      )}
      {/* The answer comes first; the street, the charts and the map below are its proof. */}
      {done && (
        <div className="move-answer-root">
          <div data-ask-card="move">
            <MoveCard report={done.report} move={done.move} reelHref={done.original ? undefined : moveReelEntry()}
              cardRef={result} onAnswer={answerOwner} original={done.original}
              onUndo={() => { if (done.original) setState({ ...done, move: done.original, original: undefined }); }} />
          </div>
          {callOn && !done.original && <CallMe report={done.report} move={done.move} />}
          <AskScout root={answerRoot} report={done.report} moveSpoken={done.move.spoken} showTip={false} />
          {coachOn && <Coach key={tourRun} id="first-answer" lang={showLang()} steps={tourFor(done.report, done.move.promote.what)} onDone={() => setCoachOn(false)} />}
        </div>
      )}
      <div ref={(n) => { live.current = n; answerRoot.current = n?.parentElement as HTMLDivElement | null; }} className="move-live">
        {state.kind === "loading" && (
          <button type="button" className="btn btn-quiet move-cancel" onClick={returnToField}>
            {showLang() === "hi" ? "खोज रोकें" : "Cancel search"}
          </button>
        )}
        {state.kind === "loading" && (
          <div className="move-stage">
            <ScoutThinking progress={progress} query={state.query} />
            <LiveMap
              query={progress.shop ? progress.shop.title : state.query}
              step={progress.steps.find((s) => s.state === "running")?.title}
              found={progress.shop ? {
                title: progress.shop.title,
                address: progress.shop.address,
                mapsUrl: progress.shop.mapsUrl,
                rating: progress.shop.rating,
                lat: progress.shop.lat,
                lng: progress.shop.lng,
                rivals: progress.places.map((r) => r.title).filter((t) => t !== progress.shop?.title),
                places: progress.places.filter((r) => r.title !== progress.shop?.title && r.lat !== undefined && r.lng !== undefined),
              } : undefined}
            />
          </div>
        )}
        {done && (
          <div className="move-stage is-done">
            <ScoutSays text={done.report.spoken} replay={done.report.mode === "replay"} auto={!!voiceLang.current && !done.savedAt} />
            <button type="button" className={`tour-replay${offerTour && !coachOn ? " is-offer" : ""}`} onClick={() => { setOfferTour(false); replayTour(); }}>
              <span aria-hidden="true" className="tour-dot" /> {showLang() === "hi" ? "Scout से समझिए (30 सेकंड)" : "Let Scout walk you through it (30 s)"}
            </button>
            <StreetCharts
              report={done.report}
              mapSlot={
                <LiveMap
                  query={done.report.shop.title}
                  found={{
                    title: done.report.shop.title,
                    address: done.report.shop.address,
                    mapsUrl: done.report.shop.mapsUrl,
                    rating: done.report.shop.rating,
                    lat: done.report.shop.lat,
                    lng: done.report.shop.lng,
                    rivals: done.report.rivals.map((r) => r.title),
                    places: done.report.rivals.filter((r) => r.lat !== undefined && r.lng !== undefined),
                  }}
                />
              }
            />
          </div>
        )}
      </div>
      </div>
      {aside && <div className="move-aside">{aside}</div>}
    </section>
  );
}
