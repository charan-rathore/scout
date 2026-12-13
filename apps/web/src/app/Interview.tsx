import { useEffect, useRef, useState } from "react";
import { useCue } from "../lib/feel";
import { api, type InterviewCall, type InterviewInfo } from "../lib/api";
import { indianMobile } from "../lib/guide";
import { createSpaceShortcut } from "../lib/space-shortcut";

const LABEL: Record<string, string> = {
  offerings: "Offerings", priceRange: "Price range", audience: "Audience", competitors: "Competitors", languages: "Languages",
  story: "Your story for reels (in What you told Scout)",
};
const POLL_MS = 3000;
const GIVE_UP_MS = 8 * 60_000;

type Phase = { kind: "idle" } | { kind: "starting" } | { kind: "live"; call: InterviewCall; started: number } | { kind: "ended"; call: InterviewCall };

/** A 5-minute interview, by phone or in the browser, that adds to the profile. Nothing is shown when the server has it switched off. */
export function Interview({ onApplied, onAvailability, onFinished, onBusy, primary }: {
  onApplied: () => void;
  onAvailability?: (available: boolean, info: InterviewInfo) => void;
  /** A call is being placed or is live, or has stopped being so. */
  onBusy?: (busy: boolean) => void;
  /** A call made on this screen has just finished with notes. */
  onFinished?: () => void;
  /** Setup: the call to the owner's phone is the main thing to do on this screen. */
  primary?: boolean;
}) {
  const [info, setInfo] = useState<InterviewInfo>();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // A pop when the call connects; a chime only when it ends with notes, a soft thud when it fails.
  useCue(phase.kind === "ended" ? `ended-${phase.call.status}` : phase.kind, { live: "pop", "ended-done": "done", "ended-failed": "land" });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const web = useRef<{ stop(): void } | undefined>(undefined);
  const consentRef = useRef<HTMLInputElement>(null);
  const [spaceHint, setSpaceHint] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.interviewInfo(controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setInfo(next);
      onAvailability?.(next.available, next);
      if (next.recovered) {
        setPhase({ kind: "ended", call: next.recovered });
        onApplied();
        return;
      }
      const call = next.active;
      if (call) setPhase({ kind: "live", call, started: Date.now() });
    }, () => {
      if (!controller.signal.aborted) setError("Scout couldn’t check the interview. Reload to try again.");
    });
    return () => controller.abort();
  }, [onAvailability, onApplied]);

  const live = phase.kind === "live" ? phase : undefined;
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    let pending = false;
    const timer = setInterval(() => {
      if (pending) return;
      pending = true;
      api.interviewCall(live.call.id, controller.signal).then((call) => {
        if (controller.signal.aborted) return;
        if (call.status === "done" || call.status === "failed") {
          web.current?.stop();
          web.current = undefined;
          setPhase({ kind: "ended", call });
          if (call.status === "done") {
            onApplied();
            onFinished?.();
          }
        } else if (call.status !== live.call.status) {
          setPhase({ kind: "live", call, started: live.started });
        }
      }, () => undefined).finally(() => { pending = false; });
      if (Date.now() - live.started > GIVE_UP_MS) {
        web.current?.stop();
        web.current = undefined;
        setPhase({ kind: "ended", call: { ...live.call, status: "failed", error: "The call took too long to finish. You can try again." } });
      }
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [live?.call.id, live?.call.status, live?.started, onApplied, onFinished]);

  useEffect(() => () => web.current?.stop(), []);

  const busy = phase.kind === "starting" || phase.kind === "live";
  useEffect(() => { onBusy?.(busy); }, [busy, onBusy]);

  // Double-tap Space talks to Scout from the first screen after sign-up, the same key as on Research. The call is
  // recorded, so Space never skips the consent box: without it, Space moves focus there and says why.
  const onSpace = useRef<(event: KeyboardEvent) => void>(() => undefined);
  onSpace.current = (event) => {
    if (!info?.available || (phase.kind !== "idle" && phase.kind !== "ended") || info.remaining === 0) return;
    event.preventDefault();
    if (consent) { void start("web"); return; }
    setSpaceHint(true);
    consentRef.current?.focus();
    consentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  useEffect(() => {
    const space = createSpaceShortcut(() => "double");
    const handler = (event: KeyboardEvent) => {
      const blocked = document.hidden || !!document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]');
      if (space(event, performance.now(), blocked)) onSpace.current(event);
    };
    addEventListener("keydown", handler);
    return () => removeEventListener("keydown", handler);
  }, []);

  if (!info) {
    if (error && onAvailability) return <p role="alert" className="creative-error">{error}</p>;
    // Setup holds the card's place while the server is asked, so what is below it doesn't jump.
    return primary ? <section className="interview interview-wait" aria-hidden="true" /> : null;
  }
  if (!info.available) return onAvailability ? <p role="status">The call isn’t available right now. Check your details and carry on.</p> : null;
  const replay = info.mode === "replay";
  const idle = phase.kind === "idle" || phase.kind === "ended";

  /** The call is recorded, so nothing starts without the tick; without it, focus moves to the box and says why. */
  function consented() {
    if (consent) return true;
    setSpaceHint(true);
    consentRef.current?.focus();
    return false;
  }

  function callPhone(form: HTMLFormElement) {
    const number = indianMobile(String(new FormData(form).get("phone")));
    if (!number) { setError("Enter your ten-digit Indian mobile number."); return; }
    if (consented()) void start("phone", number);
  }

  async function start(channel: "phone" | "web", phone?: string) {
    setError("");
    setPhase({ kind: "starting" });
    try {
      const { id } = channel === "phone" ? await api.startPhoneInterview(phone ?? "") : await api.startWebInterview();
      if (channel === "web" && !replay) {
        const { BolnaWebCall } = await import("@bolna/web-call");
        const call = new BolnaWebCall({ getSession: () => api.webInterviewSession(id) });
        call.on("error", (e) => setError(e.message));
        call.on("call-end", () => { web.current = undefined; });
        web.current = call;
        await call.start();
      } else if (channel === "web") {
        await api.webInterviewSession(id);
      }
      setPhase({ kind: "live", call: { id, channel, status: "calling", applied: [], error: null }, started: Date.now() });
      setInfo((current) => current && current.remaining !== null
        ? { ...current, remaining: Math.max(0, current.remaining - 1) }
        : current);
    } catch (e) {
      web.current?.stop();
      web.current = undefined;
      setError(e instanceof Error ? e.message : "Scout couldn’t start the call.");
      setPhase({ kind: "idle" });
    }
  }

  return (
    <section className="interview" aria-labelledby="interview-title">
      <h2 id="interview-title">Tell Scout about your business</h2>
      {replay && <p className="creative-replay">Replay sample · This interview uses sample answers.</p>}
      <p>Scout asks what you sell, who buys it, who you compete with and which languages your customers use, then how your shop started and what makes it different, so your reels can tell it. The answers are added for you to check.</p>
      {phase.kind === "ended" && (
        <p role={phase.call.status === "failed" ? "alert" : "status"} className={phase.call.status === "failed" ? "creative-error" : "creative-feedback"}>
          {phase.call.status === "done"
            ? phase.call.applied.length ? `Added from your call: ${phase.call.applied.map((key) => LABEL[key] ?? key).join(", ")}. Check them in the details, then confirm.` : "The call finished, but there was nothing new to add."
            : phase.call.error ?? "The call didn’t finish. You can try again."}
        </p>
      )}
      {live && (
        <p role="status">
          {live.call.status === "processing" ? "Reading your answers…" : live.call.channel === "phone" ? "Calling you now. Pick up and answer a few short questions." : "You’re connected. Answer Scout’s questions out loud."}
          {live.call.channel === "web" && web.current && <> <button className="btn btn-quiet" type="button" onClick={() => web.current?.stop()}>Hang up</button></>}
        </p>
      )}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {idle && info.remaining === 0 && <p>You’ve used today’s interview calls for this workspace. Try again tomorrow.</p>}
      {(idle || phase.kind === "starting") && (info.remaining === null || info.remaining > 0) && (
        <div className="account-form">
          <fieldset disabled={phase.kind === "starting"}>
            <label className="account-bring" data-guide="consent">
              <input ref={consentRef} type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); setSpaceHint(false); }} /> I agree that this call is recorded by Scout’s calling provider, Bolna, that notes from it are added to my profile, and that Scout keeps what I say in this workspace’s memory, which I can read and delete.
            </label>
            {spaceHint && <p className="interview-hint" role="status">Tick the box first.</p>}
            {primary && !replay ? (
              <>
                <form className="interview-call" onSubmit={(event) => { event.preventDefault(); callPhone(event.currentTarget); }}>
                  <label className="creative-field" data-guide="phone">Your mobile number
                    <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" maxLength={20} />
                  </label>
                  <button className="btn btn-primary btn-lg">{phase.kind === "starting" ? "Calling…" : "Call my phone"}</button>
                </form>
                <div className="creative-actions">
                  <button className="text-link" type="button" onClick={() => { if (consented()) void start("web"); }}>Talk in this browser instead</button>
                  <span className="interview-key" aria-hidden="true">or double-tap <kbd>Space</kbd></span>
                </div>
              </>
            ) : (
              <>
                <div className="creative-actions">
                  <button className={primary ? "btn btn-primary btn-lg" : "btn btn-quiet"} type="button" onClick={() => { if (consented()) void start("web"); }}>
                    {phase.kind === "starting" ? "Starting…" : replay ? "Run the sample interview" : "Talk to Scout"}
                  </button>
                  <span className="interview-key" aria-hidden="true">or double-tap <kbd>Space</kbd></span>
                </div>
                {!replay && <details className="interview-phone">
                  <summary>Call my phone instead</summary>
                  <form onSubmit={(event) => { event.preventDefault(); callPhone(event.currentTarget); }}>
                    <label className="creative-field">Your Indian mobile number
                      <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" maxLength={20} />
                    </label>
                    <button className="btn btn-quiet" disabled={!consent}>Call my phone</button>
                  </form>
                </details>}
              </>
            )}
          </fieldset>
        </div>
      )}
    </section>
  );
}
