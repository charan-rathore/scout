import { useEffect, useRef, useState } from "react";
import { Bird } from "../landing/Bird";
import { useCue } from "../lib/feel";
import { api, type InterviewCall, type InterviewInfo } from "../lib/api";

const LABEL: Record<string, string> = {
  offerings: "Offerings", priceRange: "Price range", audience: "Audience", competitors: "Competitors", languages: "Languages",
};
const POLL_MS = 3000;
const GIVE_UP_MS = 8 * 60_000;

type Phase = { kind: "idle" } | { kind: "starting" } | { kind: "live"; call: InterviewCall; started: number } | { kind: "ended"; call: InterviewCall };

/** A 3-minute interview, by phone or in the browser, that adds to the profile. Nothing is shown when the server has it switched off. */
export function Interview({ onApplied, onAvailability, onSkip }: {
  onApplied: () => void;
  onAvailability?: (available: boolean) => void;
  /** During setup the owner can continue without the call. The profile from the website stays as it is. */
  onSkip?: () => Promise<void> | void;
}) {
  const [info, setInfo] = useState<InterviewInfo>();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // A pop when the call connects; a chime only when it ends with notes, a soft thud when it fails.
  useCue(phase.kind === "ended" ? `ended-${phase.call.status}` : phase.kind, { live: "pop", "ended-done": "done", "ended-failed": "land" });
  const [consent, setConsent] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [error, setError] = useState("");
  const web = useRef<{ stop(): void } | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    api.interviewInfo(controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setInfo(next);
      onAvailability?.(next.available);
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
          if (call.status === "done") onApplied();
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
  }, [live?.call.id, live?.call.status, live?.started, onApplied]);

  useEffect(() => () => web.current?.stop(), []);

  if (!info) return error && onAvailability ? <p role="alert" className="creative-error">{error}</p> : null;
  if (!info.available) return onAvailability ? <p role="status">The Bolna interview is unavailable. You can review the website profile and continue.</p> : null;
  const replay = info.mode === "replay";
  const idle = phase.kind === "idle" || phase.kind === "ended";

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

  async function skip() {
    if (!onSkip || skipping) return;
    setSkipping(true);
    setError("");
    try {
      await onSkip();
    } catch {
      setSkipping(false);
    }
  }

  return (
    <section className="interview" aria-labelledby="interview-title">
      <div className="interview-bird"><Bird size={104} tile={false} look={live ? "scan" : undefined} title="Scout" /></div>
      <h2 id="interview-title">Tell Scout about your business</h2>
      {replay && <p className="creative-replay">Replay sample · This interview uses sample answers.</p>}
      <p>Scout asks what you sell, who buys it, who you compete with, and what languages your customers use. Review the notes before confirming.</p>
      {phase.kind === "ended" && (
        <p role={phase.call.status === "failed" ? "alert" : "status"} className={phase.call.status === "failed" ? "creative-error" : "creative-feedback"}>
          {phase.call.status === "done"
            ? phase.call.applied.length ? `Added from your call: ${phase.call.applied.map((key) => LABEL[key] ?? key).join(", ")}. Check them below, then confirm.` : "The call finished, but there was nothing new to add."
            : phase.call.error ?? "The call didn’t finish. You can try again."}
        </p>
      )}
      {live && (
        <p role="status">
          {live.call.status === "processing" ? "Reading your answers…" : live.call.channel === "phone" ? "Calling you now. Pick up and answer four short questions." : "You’re connected. Answer the four questions out loud."}
          {live.call.channel === "web" && web.current && <> <button className="btn btn-quiet" type="button" onClick={() => web.current?.stop()}>Hang up</button></>}
        </p>
      )}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {idle && info.remaining === 0 && <p>You’ve used today’s interview calls for this workspace. Try again tomorrow.</p>}
      {(idle || phase.kind === "starting") && (info.remaining === null || info.remaining > 0) && (
        <div className="account-form">
          <fieldset disabled={phase.kind === "starting"}>
            <label className="account-bring">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree that this call is recorded by Scout’s calling provider, Bolna, and that notes from it are added to my profile.
            </label>
            <div className="creative-actions">
              <button className="btn btn-primary" type="button" disabled={!consent} onClick={() => void start("web")}>
                {phase.kind === "starting" ? "Starting…" : replay ? "Run the sample interview" : "Talk to Scout"}
              </button>
            </div>
            {!replay && <details className="interview-phone">
              <summary>Call my phone instead</summary>
              <form onSubmit={(event) => {
                event.preventDefault();
                if (consent) void start("phone", String(new FormData(event.currentTarget).get("phone")));
              }}>
                <label className="creative-field">Your Indian mobile number
                  <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91…" pattern="\+91[6-9][0-9]{9}" required />
                </label>
                <button className="btn btn-quiet" disabled={!consent}>Call my phone</button>
              </form>
            </details>}
          </fieldset>
        </div>
      )}
      {onSkip && idle && (
        <p><button type="button" className="text-link" disabled={skipping} onClick={() => void skip()}>{skipping ? "Skipping…" : "Skip the call"}</button></p>
      )}
    </section>
  );
}
