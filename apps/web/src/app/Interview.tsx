import { useEffect, useRef, useState } from "react";
import { api, type InterviewCall, type InterviewInfo } from "../lib/api";

const LABEL: Record<string, string> = {
  offerings: "Offerings", priceRange: "Price range", audience: "Audience", competitors: "Competitors", languages: "Languages",
};
/** Replay places no call, so the page sends a placeholder instead of asking for a number. */
const REPLAY_NUMBER = "+919000000000";
const POLL_MS = 3000;
const GIVE_UP_MS = 8 * 60_000;

type Phase = { kind: "idle" } | { kind: "starting" } | { kind: "live"; call: InterviewCall; started: number } | { kind: "ended"; call: InterviewCall };

/** A 3-minute interview, by phone or in the browser, that adds to the profile. Nothing is shown when the server has it switched off. */
export function Interview({ onApplied }: { onApplied: () => void }) {
  const [info, setInfo] = useState<InterviewInfo>();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const web = useRef<{ stop(): void } | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    api.interviewInfo(controller.signal).then(setInfo, () => undefined);
    return () => controller.abort();
  }, []);

  const live = phase.kind === "live" ? phase : undefined;
  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      api.interviewCall(live.call.id, controller.signal).then((call) => {
        if (controller.signal.aborted) return;
        if (call.status === "done" || call.status === "failed") {
          setPhase({ kind: "ended", call });
          if (call.status === "done" && call.applied.length) onApplied();
        } else if (Date.now() - live.started > GIVE_UP_MS) {
          setPhase({ kind: "ended", call: { ...call, status: "failed", error: "The call took too long to finish. You can try again." } });
        } else if (call.status !== live.call.status) {
          setPhase({ kind: "live", call, started: live.started });
        }
      }, () => undefined);
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [live?.call.id, live?.call.status, live?.started, onApplied]);

  useEffect(() => () => web.current?.stop(), []);

  if (!info?.available) return null;
  const replay = info.mode === "replay";
  const idle = phase.kind === "idle" || phase.kind === "ended";

  async function start(channel: "phone" | "web", form: HTMLFormElement) {
    setError("");
    setPhase({ kind: "starting" });
    try {
      const { id } = channel === "phone" ? await api.startPhoneInterview(replay ? REPLAY_NUMBER : String(new FormData(form).get("phone"))) : await api.startWebInterview();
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
    } catch (e) {
      web.current = undefined;
      setError(e instanceof Error ? e.message : "Scout couldn’t start the call.");
      setPhase({ kind: "idle" });
    }
  }

  return (
    <section className="interview" aria-labelledby="interview-title">
      <h2 id="interview-title">Add to this profile in a 3-minute call</h2>
      {replay && <p className="creative-replay">Replay sample · No real call is placed. You will see a recorded example interview.</p>}
      <p>Scout asks four short questions: what you sell and your prices, who buys, who you are compared with, and your customers’ languages. Your answers fill empty profile fields, and you review them before confirming.</p>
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
          {live.call.channel === "web" && !replay && <> <button className="btn btn-quiet" type="button" onClick={() => web.current?.stop()}>Hang up</button></>}
        </p>
      )}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {idle && info.remaining === 0 && <p>You’ve used today’s interview calls for this workspace. Try again tomorrow.</p>}
      {(idle || phase.kind === "starting") && info.remaining > 0 && (
        <form className="account-form" onSubmit={(event) => { event.preventDefault(); void start("phone", event.currentTarget); }}>
          <fieldset disabled={phase.kind === "starting"}>
            <label className="account-bring">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> I agree that this call is recorded by Scout’s calling provider, Bolna, and that notes from it are added to my profile.
            </label>
            {!replay && (
              <label className="creative-field">Your mobile number
                <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+919876543210" pattern="\+91[6-9][0-9]{9}" required={!replay} />
              </label>
            )}
            <div className="creative-actions">
              <button className="btn btn-primary" disabled={!consent}>{phase.kind === "starting" ? "Starting…" : replay ? "Run the sample interview" : "Call my phone"}</button>
              {!replay && <button className="btn btn-quiet" type="button" disabled={!consent} onClick={(event) => void start("web", event.currentTarget.form!)}>Talk in the browser</button>}
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
