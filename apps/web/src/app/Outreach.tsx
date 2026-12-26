import { useEffect, useRef, useState, type FormEvent } from "react";
import { ProspectSearchInput, type BusinessProfile, type OutreachCall, type OutreachLanguage, type Pitch, type Prospect, type ProspectSearch, type SalesAnswers } from "@scout/contracts";
import { api } from "../lib/api";
import { cleanAnswers, cleanPitch } from "../lib/outreach-pitch";
import { play } from "../lib/sound";
import { usePhone } from "../lib/phone";
import { ScoutLoader } from "./ScoutLoader";
import { WorkflowShell } from "./WorkflowShell";
import "../styles/outreach.css";

type Step = "find" | "pick" | "pitch" | "calls";

const CALL_STEPS: Record<Step, string> = {
  find: "Find",
  pick: "Shortlist",
  pitch: "Script",
  calls: "Rehearse",
};

/** One tap fills in who to look for. */
const IDEAS = ["Cafés and bakeries", "Restaurants", "Kirana stores", "Hotels", "Offices", "Salons"];

const OUTCOME: Record<NonNullable<OutreachCall["outcome"]>, string> = {
  interested: "Interested",
  callback: "Call back later",
  not_interested: "Not interested",
  no_answer: "No answer",
  wrong_number: "Wrong number",
  do_not_call: "Do not call",
};

/** "101/B, 17th Main Rd, Sector 3, HSR Layout, Bengaluru, Karnataka 560102" -> "HSR Layout, Bengaluru". */
export function areaFromAddress(address?: string, city?: string): string {
  const parts = (address ?? "").split(",").map((p) => p.trim()).filter((p) => p && !/\d/.test(p) && !/^(india|near\b)/i.test(p));
  const area = parts.slice(-2).join(", ");
  return area || city || "";
}
const masked = (phone: string) => `${phone.slice(0, 3)} ••••• •${phone.slice(-4)}`;
const initial = (name: string) => name.trim().charAt(0).toUpperCase();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Opening lines, as the caller will say them (kept in step with the server's `openingLines`). */
function opening(pitch: Pitch, name: string): string[] {
  return pitch.language === "en-IN"
    ? [`Hello! Am I speaking with ${name}?`, `I'm Scout, an AI assistant calling on behalf of ${pitch.callerBusiness}.${pitch.about ? ` ${pitch.about}` : ""}`, `They would like to offer you this: ${pitch.offer} Would you be interested?`]
    : [`Namaste! Kya meri baat ${name} se ho rahi hai?`, `Main Scout hoon, ek AI assistant. Main ${pitch.callerBusiness} ki taraf se call kar rahi hoon.${pitch.about ? ` ${pitch.about}` : ""}`, `Woh aapko yeh offer dena chahte hain: ${pitch.offer} Kya aap interested honge?`];
}

export function OutreachPage() {
  const [profile, setProfile] = useState<BusinessProfile | null>();
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.profile(controller.signal).then(
      (next) => !controller.signal.aborted && setProfile(next),
      (e: Error) => !controller.signal.aborted && setError(e.message),
    );
    return () => controller.abort();
  }, []);

  const phone = usePhone();
  const [step, setStep] = useState<Step>("find");
  const [replay, setReplay] = useState(false);
  const title = step === "calls" ? "Rehearsal" : "Business calls";
  const chips = <>{replay && <span className="page-chip">Replay: sample</span>}{!phone && <span className="page-chip">Simulated calls</span>}</>;

  return (
    <WorkflowShell page="outreach" title={title} tag={replay ? <span className="page-chip">Replay: sample</span> : undefined}>
      <div className="ox-page">
        {!phone ? <header className="page-head"><h1>{title}</h1><div>{chips}</div></header> : <p className="ox-sim"><span className="page-chip">Simulated calls</span></p>}
        {error && <p className="creative-error" role="alert">{error}</p>}
        {profile === undefined && !error && <ScoutLoader lines={["Opening your profile…"]} size={80} />}
        {profile === null && <div className="creative-empty"><p>A business profile gives Scout a starting point for the search and script.</p><a className="btn btn-primary" href="/app/onboarding">Set up your profile</a></div>}
        {profile && <OutreachFlow key={profile.id} profile={profile} onProfileSaved={setProfile} step={step} setStep={setStep} onReplay={setReplay} />}
      </div>
    </WorkflowShell>
  );
}

function OutreachFlow({ profile, onProfileSaved, step, setStep, onReplay }: {
  profile: BusinessProfile;
  onProfileSaved: (profile: BusinessProfile) => void;
  step: Step;
  setStep: (step: Step) => void;
  onReplay: (replay: boolean) => void;
}) {
  const phone = usePhone();
  const [opened, setOpened] = useState<string>(); // the result being read, on computers
  const [busy, setBusy] = useState(false);
  const [rehearsing, setRehearsing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState<ProspectSearch>();
  const [searchDraft, setSearchDraft] = useState<{ customers: string; area: string; radiusKm: number }>();
  const [customers, setCustomers] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pitch, setPitch] = useState<Pitch>();
  const [calls, setCalls] = useState<Record<string, OutreachCall | "ringing">>({});
  const activeHeading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  const stopped = useRef(false);
  const savedAnswers = useRef("null");

  useEffect(() => {
    stopped.current = false;
    return () => { stopped.current = true; };
  }, []);

  // The script is built from the profile, at no cost, so it can sit beside the search from the start.
  const adopt = (draft: Pitch) => {
    savedAnswers.current = JSON.stringify(cleanAnswers(draft.answers) ?? null);
    setPitch((current) => current ?? draft);
  };
  useEffect(() => {
    const controller = new AbortController();
    api.draftPitch("hi-IN", controller.signal).then((draft) => !controller.signal.aborted && adopt(draft), () => undefined);
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (previousStep.current !== step) activeHeading.current?.focus();
    previousStep.current = step;
  }, [step]);

  const sellsToBusinesses = profile?.market === "b2b" || profile?.market === "both";
  const chosen = search?.prospects.filter((p) => picked.has(p.id)) ?? [];

  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = ProspectSearchInput.safeParse({ customers: form.get("customers"), area: form.get("area"), radiusKm: Number(form.get("radius")) });
    if (!input.success) return setError("Say who to find (for example cafés and bakeries) and where.");
    const audience = form.get("market");
    const market = audience === "b2b" || audience === "both" ? audience : undefined;
    if (busy || rehearsing || (!sellsToBusinesses && !market)) return;
    setSearchDraft({ ...input.data, radiusKm: input.data.radiusKm ?? 5 });
    setBusy(true);
    setError("");
    play("whoosh", 0.6);
    try {
      if (!sellsToBusinesses && market) onProfileSaved(await api.editProfile({ market }));
      const result = await api.findProspects(input.data);
      setSearch(result);
      onReplay(result.mode === "replay");
      setPicked(new Set(result.prospects.filter((p) => p.phone).slice(0, 5).map((p) => p.id)));
      setStep("pick");
      play("done");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toPitch() {
    setBusy(true);
    setError("");
    try {
      if (!pitch) adopt(await api.draftPitch("hi-IN"));
      setStep("pitch");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pitch || rehearsing) return;
    // The fields are bound to `pitch`, so what is approved is exactly what the opening preview shows.
    const approved = cleanPitch(pitch);
    if (!approved) return setError("Fill in who is calling, the offer and what happens next.");
    setPitch(approved);
    setCalls({});
    setRehearsing(true);
    setStep("calls");
    setError("");
    try {
      const answers = JSON.stringify(cleanAnswers(approved.answers) ?? null);
      if (answers !== savedAnswers.current) {
        try {
          onProfileSaved(await api.editProfile({ salesAnswers: cleanAnswers(approved.answers) ?? { faqs: [] } }));
          savedAnswers.current = answers;
        } catch {
          setError("Scout couldn’t save these answers to your profile. The rehearsal still uses them.");
        }
      }
      for (const prospect of chosen) {
        if (stopped.current) return;
        setCalls((c) => ({ ...c, [prospect.id]: "ringing" }));
        try {
          const call = await api.startCall({ prospect, pitch: approved, mode: "simulated" });
          setCalls((c) => ({ ...c, [prospect.id]: call }));
          play("tick", 0.4);
        } catch (e) {
          setCalls((c) => ({ ...c, [prospect.id]: { id: "x", prospectId: prospect.id, mode: "simulated", status: "failed", transcript: [], error: (e as Error).message, at: new Date().toISOString() } }));
        }
      }
      play("done");
    } finally {
      if (!stopped.current) setRehearsing(false);
    }
  }

  const setLanguage = (language: OutreachLanguage) => pitch && setPitch({ ...pitch, language });
  const answers: SalesAnswers = pitch?.answers ?? { faqs: [] };
  const setAnswers = (next: Partial<SalesAnswers>) => pitch && setPitch({ ...pitch, answers: { ...answers, ...next } });
  const setFaq = (i: number, field: "question" | "answer", value: string) =>
    setAnswers({ faqs: answers.faqs.map((f, j) => (j === i ? { ...f, [field]: value } : f)) });
  const edit = (field: "callerBusiness" | "about" | "offer" | "nextStep") => (e: { target: { value: string } }) =>
    pitch && setPitch({ ...pitch, [field]: e.target.value });

  const order = Object.keys(CALL_STEPS) as Step[];
  const at = order.indexOf(step);
  const reachable = (key: Step) => key === "find" || (key === "pick" && !!search) || (key === "pitch" && !!pitch && chosen.length > 0);
  const made = chosen.flatMap((p) => { const c = calls[p.id]; return c && c !== "ringing" ? [c] : []; });
  const count = (outcome: OutreachCall["outcome"]) => made.filter((c) => c.outcome === outcome).length;
  const said = { interested: count("interested"), later: count("callback"), no: count("not_interested") + count("do_not_call") };
  // calls that ended without an answer either way, so the line and the three counts add up to the calls done
  const rest = [
    [count("no_answer"), "did not answer"],
    [count("wrong_number"), "reached a wrong number"],
    [made.length - said.interested - said.later - said.no - count("no_answer") - count("wrong_number"), "did not finish"],
  ].filter(([n]) => Number(n) > 0).map(([n, what]) => `${n} ${what}`);
  const showPhone = !!pitch && !!chosen[0] && (step === "pitch" || step === "calls");
  const showPreview = !!pitch && (step === "pitch" ? !!chosen[0] : !phone && (step === "find" || step === "pick"));
  const example = chosen[0]?.name ?? "Morning Batch";
  const reading = step === "calls" && !phone ? (made.find((c) => c.prospectId === opened) ?? made[0]) : undefined;
  const readingName = chosen.find((p) => p.id === reading?.prospectId)?.name;
  const invented = search?.mode === "replay";
  const languages = pitch && (
    <div className="ox-lang" role="group" aria-label="Call language">
      {(["en-IN", "hi-IN"] as const).map((l) => (
        <button key={l} type="button" className={pitch.language === l ? "is-on" : ""} aria-pressed={pitch.language === l} onClick={() => setLanguage(l)}>
          {l === "hi-IN" ? "Hinglish" : "English"}
        </button>
      ))}
    </div>
  );

  return (
    <div className="ox-flow">
      {search && (
        <ol className="ox-progress" aria-label="Business calls progress">
          {order.map((key, i) => (
            <li key={key} data-done={i < at || undefined}>
              <button type="button" aria-current={step === key ? "step" : undefined}
                disabled={step !== key && (!reachable(key) || busy || rehearsing)} onClick={() => setStep(key)}>
                {CALL_STEPS[key]}
              </button>
            </li>
          ))}
        </ol>
      )}
      {error && <p className="creative-error" role="alert">{error}</p>}

      <div className={showPreview || showPhone || reading ? "ox-layout has-side" : "ox-layout"}>
        <div className="ox-main">
          {step === "find" && (
            <section>
              <h2 ref={activeHeading} tabIndex={-1}>Who should buy from you?</h2>
              <form className="ox-find" onSubmit={find}>
                <fieldset disabled={busy}>
                  <ul className="ox-ideas" aria-label="Quick picks">
                    {IDEAS.map((idea) => (
                      <li key={idea}><button type="button" aria-pressed={customers === idea} onClick={() => setCustomers(idea)}>{idea}</button></li>
                    ))}
                  </ul>
                  <label className="creative-field ox-wide">
                    <span>Or describe them</span>
                    <input name="customers" required maxLength={200} placeholder="cafés and bakeries" value={customers} onChange={(e) => setCustomers(e.target.value)} />
                  </label>
                  <label className="ox-row">
                    <span>Where</span>
                    <input name="area" required maxLength={160} defaultValue={searchDraft?.area ?? areaFromAddress(profile.location?.address, profile.location?.city)} placeholder="HSR Layout, Bengaluru" />
                  </label>
                  <label className="ox-row ox-choose">
                    <span>How far</span>
                    <select name="radius" defaultValue={String(searchDraft?.radiusKm ?? 5)}>
                      {[2, 5, 10].map((km) => <option key={km} value={km}>{km} km</option>)}
                    </select>
                  </label>
                  {!sellsToBusinesses && (
                    <label className="creative-field ox-wide">
                      <span>Who do you sell to?</span>
                      <select name="market" defaultValue="" required>
                        <option value="" disabled>Choose your audience</option>
                        <option value="b2b">Businesses only</option>
                        <option value="both">People and businesses</option>
                      </select>
                      <small>Saved to your business profile when you search.</small>
                    </label>
                  )}
                  <div className="ox-wide pin-action"><button className="btn btn-primary btn-lg">{busy ? "Searching Google Maps…" : "Find businesses"}</button></div>
                </fieldset>
              </form>
            </section>
          )}

          {step === "pick" && search && (
            <section>
              <h2 ref={activeHeading} tabIndex={-1}>Pick who to call</h2>
              <p className="ox-note">
                {search.prospects.length} {search.mode === "replay" ? "sample businesses" : "found on Google Maps"} for {search.customers} within {search.radiusKm} km of {search.origin?.label ?? search.area}.
                {search.skipped.tooFar ? ` ${search.skipped.tooFar} further away left out.` : ""}
                {search.mode === "replay" ? " Replay sample: fictional businesses and numbers." : ""}
              </p>
              <ul className="ox-prospects">
                {search.prospects.map((p) => (
                  <li key={p.id}>
                    <label className={p.phone ? "" : "is-off"}>
                      <span className="ox-avatar" aria-hidden="true">{initial(p.name)}</span>
                      <span className="ox-name">
                        <b>{p.name}</b>
                        <small>{[p.category, p.distanceKm !== undefined ? `${p.distanceKm} km` : undefined].filter(Boolean).join(" · ")}</small>
                        {p.rating && <small><span className="ox-star" aria-hidden="true">★</span> {p.rating.value} ({p.rating.count.toLocaleString("en-IN")})</small>}
                        <span className="ox-phone">{p.phone ? masked(p.phone) : "No phone listed"}</span>
                      </span>
                      <input
                        type="checkbox"
                        disabled={!p.phone}
                        checked={picked.has(p.id)}
                        onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })}
                      />
                    </label>
                  </li>
                ))}
              </ul>
              <div className="ox-selection pin-action">
                <p role="status">{chosen.length ? `${chosen.length} selected` : "Select businesses with a phone number."}</p>
                <button type="button" className="btn btn-primary btn-lg" disabled={!chosen.length || busy} onClick={() => void toPitch()}>
                  {busy ? "Writing your pitch…" : "Review call script"}
                </button>
              </div>
            </section>
          )}

          {step === "pitch" && pitch && (
            <section className="ox-card">
              <h2 ref={activeHeading} tabIndex={-1}>Approve what Scout says</h2>
              <form className="ox-pitch" onSubmit={(e) => void approve(e)}>
                {phone && languages}
                <label className="creative-field"><span>Calling for</span><input name="callerBusiness" value={pitch.callerBusiness} onChange={edit("callerBusiness")} maxLength={120} required /></label>
                <label className="creative-field"><span>About you, in one line</span><input name="about" value={pitch.about ?? ""} onChange={edit("about")} maxLength={200} /></label>
                <label className="creative-field"><span>Your offer</span><textarea name="offer" rows={2} value={pitch.offer} onChange={edit("offer")} maxLength={200} required /></label>
                <label className="creative-field"><span>If they are interested</span><input name="nextStep" value={pitch.nextStep} onChange={edit("nextStep")} maxLength={200} required /></label>
                <details className="ox-answers">
                  <summary>Prices and answers Scout may give</summary>
                  <div>
                    <p className="ox-note">Scout says a price or term only if it is written here. For anything else it says your team will confirm. Saved to your profile when you approve.</p>
                    <label className="creative-field"><span>Prices you’re OK to share</span><textarea name="prices" rows={2} value={answers.prices ?? ""} onChange={(e) => setAnswers({ prices: e.target.value })} maxLength={400} placeholder="Filter coffee ₹450 a kg, minimum 5 kg" /></label>
                    <label className="creative-field"><span>Delivery, minimum order and payment</span><textarea name="terms" rows={2} value={answers.terms ?? ""} onChange={(e) => setAnswers({ terms: e.target.value })} maxLength={400} placeholder="Free delivery within 5 km. UPI, or 15 days’ credit after the first order." /></label>
                    {answers.faqs.map((f, i) => (
                      <div className="ox-faq" key={i}>
                        <label className="creative-field"><span>If they ask</span><input value={f.question} onChange={(e) => setFaq(i, "question", e.target.value)} maxLength={160} placeholder="Do you make custom blends?" /></label>
                        <label className="creative-field"><span>Scout says</span><input value={f.answer} onChange={(e) => setFaq(i, "answer", e.target.value)} maxLength={300} placeholder="Yes, from 10 kg" /></label>
                        <button type="button" className="text-link" onClick={() => setAnswers({ faqs: answers.faqs.filter((_, j) => j !== i) })}>Remove</button>
                      </div>
                    ))}
                    {answers.faqs.length < 6 && (
                      <button type="button" className="text-link" onClick={() => setAnswers({ faqs: [...answers.faqs, { question: "", answer: "" }] })}>
                        Add {answers.faqs.length ? "another" : "a"} question they might ask
                      </button>
                    )}
                  </div>
                </details>
                <p className="ox-note">Scout says it is an AI, stops at the first no, and never calls between 10 pm and 8 am. For the demo, calls to these businesses are simulated.</p>
                <button className="btn btn-primary btn-lg">Approve and rehearse {chosen.length === 1 ? "call" : `${chosen.length} calls`}</button>
              </form>
            </section>
          )}

          {step === "calls" && pitch && (
            <section>
              <h2 ref={activeHeading} tabIndex={-1} className="sr-only">Rehearsal results</h2>
              <p className="ox-note" role="status">{rehearsing ? `Rehearsing ${made.length + 1} of ${chosen.length}…` : `${made.length} of ${chosen.length} calls done. Offer: “${pitch.offer}”`}</p>
              <dl className="ox-score">
                {Object.entries(said).map(([label, n]) => <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}
              </dl>
              {rest.length > 0 && <p className="ox-note ox-rest">Also: {rest.join(", ")}.</p>}
              <ul className="ox-calls" aria-live="polite">
                {chosen.map((p: Prospect) => {
                  const c = calls[p.id];
                  const done = c && c !== "ringing" ? c : undefined;
                  return (
                    <li key={p.id} data-state={c === "ringing" ? "ringing" : done ? done.outcome ?? done.status : "waiting"} data-open={(!!reading && reading.prospectId === p.id) || undefined}>
                      <div className="ox-call-row">
                        <b className="ox-name">{done && !phone && done.transcript.length > 0
                          ? <button type="button" className="ox-open" aria-pressed={reading?.prospectId === p.id} onClick={() => setOpened(p.id)}>{p.name}</button>
                          : p.name}</b>
                        {done && <span className={`ox-outcome ox-${done.outcome ?? done.status}`}>{done.outcome ? OUTCOME[done.outcome] : done.status === "failed" ? "Failed" : ""}</span>}
                      </div>
                      {done && (done.summary || done.error) && <p className="ox-summary">{done.summary ?? done.error}</p>}
                      <p className="ox-source">
                        {c === "ringing" ? "Calling…" : !done ? "Waiting" : `${invented ? "Invented business · " : ""}${done.mode === "simulated" ? "simulated call" : "real call"}`}
                      </p>
                      {done && phone && done.transcript.length > 0 && (
                        <details>
                          <summary>Read the call</summary>
                          <Transcript lines={done.transcript} them={p.name} />
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!rehearsing && <div className="pin-action"><button type="button" className="btn btn-primary btn-lg" onClick={() => setStep("pick")}>Call more businesses</button></div>}
            </section>
          )}
        </div>

        {(showPreview || showPhone || reading) && (
          <div className="ox-side">
            {reading && readingName && (
              <section className="ox-panel" aria-label={`The call to ${readingName}`}>
                <header><h2>{readingName}</h2><span className="ox-source">{invented ? "Invented business · " : ""}simulated call</span></header>
                <Transcript lines={reading.transcript} them={readingName} />
              </section>
            )}
            {showPreview && (
              <section className="ox-panel ox-preview" aria-labelledby="ox-say">
                <header><h2 id="ox-say">What Scout will say</h2>{!phone && languages}</header>
                {!chosen[0] && <p className="ox-note">Example with a sample business name</p>}
                {opening(pitch!, example).map((line) => <p className="ox-bubble" key={line}><small>Scout</small>{line}</p>)}
                {(step === "find" || step === "pick") && <label className="creative-field"><span>Your offer</span><textarea rows={2} value={pitch!.offer} onChange={edit("offer")} maxLength={200} /></label>}
              </section>
            )}
            {showPhone && <TryOnPhone pitch={pitch!} prospect={chosen[0]!} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** A call as a chat: Scout on one side, whoever answered on the other. */
function Transcript({ lines, them }: { lines: OutreachCall["transcript"]; them: string }) {
  return (
    <dl className="ox-transcript">
      {lines.map((t, i) => (
        <div key={i} data-scout={t.speaker === "scout" || undefined}><dt>{t.speaker === "scout" ? "Scout" : them}</dt><dd>{t.text}</dd></div>
      ))}
    </dl>
  );
}

type TestCallStatus = Awaited<ReturnType<typeof api.testCallStatus>>;

/**
 * "Hear it on your phone": Scout really rings a team phone with the pitch as it stands, playing the call it would make to the
 * first business picked, so the owner hears the agent before approving. The server only dials its own test list.
 */
function TryOnPhone({ pitch, prospect }: { pitch: Pitch; prospect: Prospect }) {
  const [status, setStatus] = useState<TestCallStatus | null>();
  const [phone, setPhone] = useState("");
  const [call, setCall] = useState<OutreachCall>();
  const [busyCall, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const inFlight = useRef(false); // one real call at a time: each press rings a phone and uses the day's allowance
  const gone = useRef(false);

  const refresh = (signal?: AbortSignal) =>
    api.testCallStatus(signal).then(
      (s) => !signal?.aborted && !gone.current && setStatus(s),
      () => !signal?.aborted && !gone.current && setStatus(null),
    );
  useEffect(() => {
    gone.current = false;
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => {
      controller.abort();
      gone.current = true;
    };
  }, []);

  // A clock while the call is live, so a quiet line still reads as a call in progress.
  useEffect(() => {
    if (!busyCall) return;
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busyCall]);

  async function ring(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!status?.ready || blocked || inFlight.current) return;
    const said = cleanPitch(pitch);
    if (!said) return setError("Fill in who is calling, the offer and what happens next first.");
    inFlight.current = true;
    setBusy(true);
    setSeconds(0);
    setError("");
    setCall(undefined);
    try {
      let c = await api.startCall({ prospect, pitch: said, mode: "test_call", testNumber: phone });
      setCall(c);
      // The server keeps a call "calling" until Bolna's transcript is in, at most 5 minutes from the start.
      for (let i = 0; i < 110 && c.status === "calling" && !gone.current; i++) {
        await pause(3000);
        c = await api.callStatus(c.id, prospect.id).catch(() => c); // one lost poll does not end a live call
        if (!gone.current) setCall(c);
      }
      if (c.status === "calling" && !gone.current) setError("Bolna has not sent the call back yet. Try again in a minute.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inFlight.current = false;
      if (!gone.current) {
        setBusy(false);
        void refresh();
      }
    }
  }

  const blocked = status?.quietHours || status?.callsLeftToday === 0;
  return (
    <aside className="ox-try" aria-labelledby="ox-try-title">
      <h2 id="ox-try-title">Test on your phone</h2>
      {status === undefined ? <p className="ox-note" role="status">Checking phone test availability…</p> : !status?.ready ? (
        <p className="ox-note">Phone tests are unavailable here. You can still review the script and rehearse the calls.</p>
      ) : (
        <>
          <p className="ox-note">
            Hear the opening for <b>{prospect.name}</b> in {pitch.language === "en-IN" ? "English" : "Hinglish"} on your own phone.
          </p>
          {status?.ready && (
            <form className="ox-try-form" onSubmit={(e) => void ring(e)}>
              <label className="creative-field">
                <span>Your phone</span>
                <input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98xxx xxxxx" maxLength={20} required value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busyCall} />
              </label>
              <button className="btn btn-quiet" disabled={busyCall || blocked} aria-busy={busyCall}>{busyCall ? "Calling…" : call ? "Call again" : "Call my phone"}</button>
            </form>
          )}
          {status && (
            <p className="ox-note">
              {status.quietHours
                ? "No calls between 10 pm and 8 am India time."
                : `Only phones on the team list ring. ${status.callsLeftToday} test ${status.callsLeftToday === 1 ? "call" : "calls"} left today.`}
            </p>
          )}
          {!!error && <p className="creative-error" role="alert">{error}</p>}
          {call && (
            <div className="ox-try-call">
              <div className="ox-call-row" aria-live="polite">
                {call.status === "calling" ? (
                  <span className="ox-try-live"><span className="ox-live-dot" aria-hidden="true" />Calling your phone</span>
                ) : call.outcome ? (
                  <span className={`ox-outcome ox-${call.outcome}`}>{OUTCOME[call.outcome]}</span>
                ) : (
                  <span className="ox-outcome ox-failed">Failed</span>
                )}
                {call.status === "calling" && <span className="ox-clock" aria-hidden="true">{clock(seconds)}</span>}
              </div>
              {call.status === "calling" && !call.transcript.length && <p className="ox-summary">What was said shows here when the call ends.</p>}
              {call.status !== "calling" && (call.summary || call.error) && <p className="ox-summary">{call.summary ?? call.error}</p>}
              {call.transcript.length > 0 && <Transcript lines={call.transcript} them="You" />}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
