import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { play } from "../lib/sound";
import { ProfileEditInput, ProfileLinkInput, type BusinessProfile, type ProfileSourceKind } from "@scout/contracts";
import { api, ScoutApiError, type Health, type WebsiteContacts } from "../lib/api";
import { currentWorkspace } from "../lib/accounts";
import { publicSource, readResearchLocation, RESEARCH_CALL_BUDGET, setupDestination, workflowHref } from "../lib/workflow";
import { WorkflowShell } from "./WorkflowShell";
import { MarketChoice } from "./MarketChoice";
import { businessCallsShown } from "../lib/features";
import { OutreachFlow } from "./Outreach";
import GeneratedReels from "./GeneratedReels";
import MemoryBook from "./MemoryBook";
import BusinessPhotos from "./BusinessPhotos";
import { answerWith } from "../lib/clarify-option";
import { readMoveIntent } from "../lib/move-reel";
import { useVoiceInput } from "../lib/voice";
import { isVoiceLang, VOICE_LANGS, type VoiceLang } from "../lib/voice-text";
import { inDemo } from "./AccountGate";
import { Interview } from "./Interview";
import { ScoutLoader } from "./ScoutLoader";
import { MapsHelp } from "./Onboarding";
import { isMapsLink } from "../lib/onboarding-intent";
import "../styles/profile.css";

const SAMPLE_LINK = "https://masalaandco.example/";
const BUILD_LINES = {
  website: ["Opening the website…", "Reading what the business sells…", "Looking for its Google Maps listing…", "Collecting customer reviews…", "Drafting the profile…"],
  maps: ["Opening the Google Maps listing…", "Reading the rating and reviews…", "Visiting the listing’s website…", "Quoting customers word for word…", "Drafting the profile…"],
  both: ["Opening the website…", "Pinning the Google Maps listing…", "Collecting customer reviews…", "Quoting customers word for word…", "Drafting the profile…"],
} as const;
const SOURCE_LABEL: Record<ProfileSourceKind, string> = {
  maps: "Google Maps", website: "Website", interview: "Interview", manual: "Manual edit",
};
const FIELDS: Array<{
  key: "name" | "category" | "summary" | "offerings" | "audience" | "tone" | "languages" | "competitors";
  label: string;
  max: number;
  list?: boolean;
}> = [
  { key: "name", label: "Business name", max: 120 },
  { key: "category", label: "Category", max: 80 },
  { key: "summary", label: "About the business", max: 600 },
  { key: "offerings", label: "Offerings", max: 80, list: true },
  { key: "tone", label: "Tone of voice", max: 120 },
  { key: "languages", label: "Languages", max: 30, list: true },
  { key: "audience", label: "Audience", max: 240 },
  { key: "competitors", label: "Competitors", max: 80, list: true },
];

function priceText({ min, max }: { min?: number; max?: number }) {
  const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  return min !== undefined && max !== undefined ? `${rupees(min)} to ${rupees(max)}` : min !== undefined ? `from ${rupees(min)}` : `up to ${rupees(max ?? 0)}`;
}

function Source({ profile, field }: { profile: BusinessProfile; field: string }) {
  const source = profile.fieldSources[field];
  return source ? <small className={source === "manual" ? "creative-manual" : undefined}>{SOURCE_LABEL[source]}</small> : null;
}

function LinkForm({ busy, replay, create }: { busy: boolean; replay: boolean; create: (link: string, mapsLink?: string) => void }) {
  const saved = replay ? undefined : currentWorkspace()?.sourceLink ?? undefined;
  return (
    <form className="creative-empty" onSubmit={(event) => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const site = String(data.get("link") ?? "").trim();
      const maps = String(data.get("maps") ?? "").trim();
      if (!site) create(maps);
      else if (!maps && isMapsLink(site)) create(site);
      else create(site, maps || undefined);
    }}>
      <label className="creative-field">
        {replay ? "Website or Google Maps link" : "Business website"}
        <input name="link" inputMode="url" defaultValue={saved && !isMapsLink(saved) ? saved : undefined} placeholder={replay ? SAMPLE_LINK : "your-business.com"} maxLength={500} />
      </label>
      {!replay && <label className="creative-field">
        Google Maps link <small>brings real customer reviews</small>
        <input name="maps" inputMode="url" defaultValue={saved && isMapsLink(saved) ? saved : undefined} placeholder="maps.app.goo.gl/…" maxLength={500} />
      </label>}
      {!replay && <MapsHelp />}
      <div className="creative-actions">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Building profile…" : "Build profile"}</button>
        {replay && <button className="btn btn-quiet" type="button" disabled={busy} onClick={() => create(SAMPLE_LINK)}>Use sample business</button>}
      </div>
    </form>
  );
}

export function BusinessProfilePage() {
  const guided = location.pathname.replace(/\/$/, "") === "/app/onboarding";
  const research = readResearchLocation();
  const [health, setHealth] = useState<Health>();
  const [profile, setProfile] = useState<BusinessProfile | null>();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => new URLSearchParams(location.search).has("sourceError")
    ? "Scout couldn’t read the business website. Check the link and try again." : "");
  const [brief, setBrief] = useState<string>();
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLang>(currentWorkspace()?.language ?? "en-IN");
  const dictation = useVoiceInput({
    lang: voiceLanguage,
    onInterim: () => undefined,
    onFinal: (text) => setBrief(text.slice(0, 2000)),
  });
  const dictating = dictation.pending || dictation.listening;
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchError, setResearchError] = useState("");
  const [clarifications, setClarifications] = useState<string[]>([]);
  const [callPanel, setCallPanel] = useState<"unopened" | "open" | "hidden">("unopened");
  const callPanelRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState(false);
  const [contacts, setContacts] = useState<WebsiteContacts | null>(null);
  const [, setInterviewAvailable] = useState<boolean>();
  const [building, setBuilding] = useState<"website" | "maps" | "both">();

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([api.health(controller.signal), api.profile(controller.signal)]).then(([h, p]) => {
      if (!controller.signal.aborted) {
        setHealth(h);
        setProfile(p);
      }
    }, (e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (callPanel === "open" && matchMedia("(max-width: 680px)").matches) {
      callPanelRef.current?.scrollIntoView({ block: "start" });
    }
  }, [callPanel]);

  const profileId = profile?.id;
  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    api.websiteContacts(controller.signal).then((next) => {
      if (!controller.signal.aborted) setContacts(next);
    }, () => undefined);
    return () => controller.abort();
  }, [profileId, profile?.mapsUrl]);

  const refreshProfile = useCallback(() => {
    void api.profile().then((next) => {
      if (next) setProfile(next);
    }, () => setError("Scout couldn’t reload the call notes. Reload to try again."));
  }, []);

  const replay = health?.mode === "replay";
  const sampleProfile = profile?.sources.some((source) => source.mode === "replay");
  const website = !sampleProfile && publicSource(profile?.website);
  const maps = !sampleProfile && publicSource(profile?.mapsUrl);
  const contactSource = publicSource(contacts?.sourceUrl);
  const interviewed = profile?.sources.some(({ kind }) => kind === "interview") ||
    Object.values(profile?.fieldSources ?? {}).includes("interview");

  async function createProfile(link: string, mapsLink?: string, keep?: BusinessProfile) {
    const result = ProfileLinkInput.safeParse(mapsLink ? { link, mapsLink } : { link });
    if (!result.success) {
      setError("Enter a website or Google Maps link up to 500 characters.");
      return;
    }
    if (replay && result.data.link.replace(/\/$/, "") !== SAMPLE_LINK.replace(/\/$/, "")) {
      // This copy of Scout has no live data keys, so it cannot open a real listing. Say that, not something cryptic.
      setError("This copy of Scout is running without its Google Maps key, so it can't read your shop yet. Choose Use sample business to see how the profile works; your link will work once the server's keys are on.");
      return;
    }
    setBuilding(mapsLink ? "both" : isMapsLink(result.data.link) ? "maps" : "website");
    setBusy(true);
    setError("");
    setSaved(false);
    play("whoosh", 0.6);
    try {
      const created = keep
        ? await api.enrichProfile(keep.id, result.data.mapsLink ?? result.data.link)
        : await api.createProfile(result.data.link, result.data.mapsLink);
      play("done");
      if (!keep || created.mapsUrl !== keep.mapsUrl) setContacts(null);
      if (!keep) {
        setBrief(undefined);
        setResearchError("");
        setClarifications([]);
        setCallPanel("unopened");
      }
      setInterviewAvailable(undefined);
      setProfile(created);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setBuilding(undefined);
    }
  }

  async function confirmProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const form = new FormData(event.currentTarget);
    const changed = FIELDS.flatMap(({ key, list }) => {
      const entered = form.get(key);
      if (typeof entered !== "string") return [];
      const value = list ? entered.split("\n").map((part) => part.trim()).filter(Boolean) : entered.trim();
      return JSON.stringify(value) === JSON.stringify(profile[key] ?? "") ? [] : [[key, value]];
    });
    const update = { ...Object.fromEntries(changed), confirmed: true };
    const result = ProfileEditInput.safeParse(update);
    if (!result.success) {
      const field = FIELDS.find(({ key }) => key === result.error.issues[0]?.path[0]);
      setError(`Check ${field?.label.toLowerCase() ?? "the profile"}: ${result.error.issues[0]?.message}`);
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      setProfile(await api.editProfile(update));
      play("done");
      if (returnToJourney) {
        location.assign(nextPage);
        return;
      }
      setEditing(false);
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const nextPage = guided ? setupDestination() : "/app";
  const nextLabel = nextPage.startsWith("/app/outreach") ? "business calls" : nextPage.startsWith("/app/storyboard") ? "storyboard" : "research";
  const returnToJourney = guided && (nextLabel !== "research" || Boolean(research) || readMoveIntent());
  const callsOpened = callPanel === "open";
  const subject = profile?.category || profile?.offerings[0];
  const researchBrief = brief ?? new URLSearchParams(location.search).get("q")?.slice(0, 2000) ??
    (subject ? `Find comparable ads for ${subject} and what customers say about it. I want ideas for a reel.` : "");

  async function startResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = researchBrief.trim();
    if (!profile || !text || busy || researchBusy || dictating) return;
    setResearchBusy(true);
    setResearchError("");
    setClarifications([]);
    setSaved(false);
    try {
      if (!profile.confirmed) setProfile(await api.editProfile({ confirmed: true }));
      const { investigation, revision } = await api.create(text, undefined, RESEARCH_CALL_BUDGET);
      location.assign(workflowHref("/app", { id: investigation.id, revision: revision.number }));
    } catch (e) {
      if (e instanceof ScoutApiError && e.code === "clarification_needed") {
        const details = e.details as { options?: string[] } | undefined;
        setClarifications(details?.options ?? []);
      }
      setResearchError((e as Error).message);
    } finally {
      setResearchBusy(false);
    }
  }

  const interview = profile && (!guided || !profile.confirmed)
    ? guided && interviewed
      ? <p className="creative-feedback" role="status">Interview saved. Check the details, then choose your next step.</p>
      : <Interview key={profile.id} onApplied={refreshProfile} onAvailability={setInterviewAvailable} />
    : null;

  return (
    <WorkflowShell page={guided && !profile?.confirmed ? "onboarding" : "profile"} research={research}>
      <div className="bp-page">
      <div className="creative-intro">
        <div>
          <h1>{profile?.name ?? (guided ? <>Set up your <em>business profile</em></> : <>Business <em>profile</em></>)}</h1>
          {profile ? <p>{[profile.category, profile.location?.city].filter(Boolean).join(" · ")}</p> :
            <p>Start with a business website or Google Maps link.</p>}
        </div>
        {profile && <div className="bp-head-end">
          <span className={profile.confirmed ? "creative-tag creative-verified" : "creative-tag"}>{profile.confirmed ? "Confirmed" : "Not checked yet"}</span>
          {returnToJourney && !editing && !building && (profile.confirmed
            ? <a className="btn btn-primary" href={nextPage}>Continue to {nextLabel} <span aria-hidden="true">→</span></a>
            : <form onSubmit={confirmProfile}><button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : `Confirm and continue to ${nextLabel}`}</button></form>)}
        </div>}
      </div>
      {guided && profile && !profile.confirmed && !sampleProfile && (
        <p className="bp-not-yours">Not your shop? <a className="text-link" href="/app/account/business">Start with yours</a></p>
      )}

      {(replay || sampleProfile) && <p className="creative-replay">Replay sample · Fictional business and customer reviews.</p>}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {saved && <p className="creative-feedback" role="status">Profile saved and confirmed.</p>}
      {profile === undefined && !error && <ScoutLoader lines={["Opening your profile…"]} size={80} />}
      {building && <div className="bp-building"><ScoutLoader lines={BUILD_LINES[building]} /></div>}

      {profile === null && !building && (
        <div className="bp-start">
          <div className="bp-start-l">
            <LinkForm busy={busy} replay={replay} create={(link, mapsLink) => void createProfile(link, mapsLink)} />
            <ul className="bp-gets" aria-label="What Scout builds from one link">
              {[
                ["Basics, with sources", "Name, category, offerings and tone, each labelled with where it came from."],
                ["Customer voice", "Themes from real reviews, quoted word for word with their source."],
                ["Yours to correct", "Edit anything. Your edits are marked as yours and never overwritten."],
                ["Research that knows you", "Every investigation and storyboard starts from the confirmed profile."],
              ].map(([h, d], i) => (
                <li key={h}>
                  <span className="num">{String(i + 1).padStart(2, "0")}</span>
                  <b>{h}</b>
                  <p>{d}</p>
                </li>
              ))}
            </ul>
          </div>
          <figure className="bp-preview" aria-label="What a finished profile looks like (sample)">
            <div className="bp-prev-card">
              <header>
                <span className="bp-prev-av" aria-hidden>
                  M
                </span>
                <div>
                  <b>Masala &amp; Co. Café</b>
                  <small>Café · Indiranagar, Bengaluru</small>
                </div>
                <em>Confirmed</em>
              </header>
              <dl>
                <div>
                  <dt>Offerings</dt>
                  <dd>
                    Filter coffee, masala chai, ragi pancakes <small>Website</small>
                  </dd>
                </div>
                <div>
                  <dt>Languages</dt>
                  <dd>
                    English, Hindi, Kannada <small>Website</small>
                  </dd>
                </div>
                <div>
                  <dt>Rating</dt>
                  <dd>
                    4.4 / 5 · 1,280 reviews <small>Google Maps</small>
                  </dd>
                </div>
              </dl>
              <div className="bp-prev-voice">
                <small>Customer voice · Coffee</small>
                <blockquote>“The filter coffee here is the best I have had in Bangalore, strong and not too sweet.”</blockquote>
                <figcaption>Google review</figcaption>
              </div>
            </div>
            <figcaption>Sample profile. The business and reviews are fictional.</figcaption>
          </figure>
        </div>
      )}

      {profile && !building && (
        <>
        {!editing && !inDemo() && !returnToJourney && (
          <section className="bp-actions" aria-label={businessCallsShown ? "Research and business calls" : "Research"} key={profile.id}>
            <div className={businessCallsShown ? "bp-action-grid" : "bp-action-grid is-single"}>
              <form className="bp-research" onSubmit={startResearch} aria-labelledby="bp-research-title">
                <h2 id="bp-research-title">Research a reel</h2>
                <label className="creative-field">
                  <span>What should Scout look into?</span>
                  <textarea value={researchBrief} onChange={(event) => setBrief(event.target.value)} rows={3}
                    maxLength={2000} required disabled={researchBusy || dictating} placeholder="An ad you liked, an offering or an idea you want to explore" />
                </label>
                {dictation.supported && (
                  <div className="bp-voice">
                    <button type="button" className="text-link" aria-pressed={dictating} disabled={busy || researchBusy}
                      onClick={() => { if (dictating) dictation.stop(); else dictation.start(); }}>
                      {dictation.listening ? "Stop dictation" : dictation.pending ? "Cancel microphone" : "Dictate brief"}
                    </button>
                    <select aria-label="Dictation language" value={voiceLanguage} disabled={busy || researchBusy || dictating}
                      onChange={(event) => { if (isVoiceLang(event.target.value)) setVoiceLanguage(event.target.value); }}>
                      {VOICE_LANGS.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
                    </select>
                  </div>
                )}
                {dictation.error && <p className="creative-error" role="alert">{dictation.error}</p>}
                {researchError && <p className="creative-error" role="alert">{researchError}</p>}
                {clarifications.length > 0 && <div className="creative-actions">
                  {clarifications.map((option) => <button key={option} type="button" className="btn btn-quiet" onClick={() => {
                    setBrief(answerWith(researchBrief, option));
                    setClarifications([]);
                    setResearchError("");
                  }}>{option}</button>)}
                </div>}
                <div className="creative-actions">
                  <button className="btn btn-primary" disabled={busy || researchBusy || dictating || !researchBrief.trim()}>
                    {researchBusy ? "Starting research…" : profile.confirmed ? "Start research" : "Confirm & start research"}
                    {!researchBusy && <span aria-hidden="true"> →</span>}
                  </button>
                  {!profile.confirmed && <button className="text-link" type="submit" form="bp-confirm-only" disabled={busy || researchBusy || dictating}>Confirm only</button>}
                </div>
              </form>
              {businessCallsShown && (
                <div className="bp-outreach">
                  <h2>Business calls</h2>
                  <p>Find nearby businesses, shortlist who to call and rehearse your pitch.</p>
                  <button className="btn btn-quiet" type="button" aria-controls="bp-calls" aria-expanded={callsOpened}
                    disabled={busy || researchBusy} onClick={() => setCallPanel(callsOpened ? "hidden" : "open")}>
                    {callsOpened ? "Hide business calls" : "Open business calls"}
                    <span aria-hidden="true">{callsOpened ? " ↑" : " ↓"}</span>
                  </button>
                </div>
              )}
            </div>
            {!profile.confirmed && <form id="bp-confirm-only" onSubmit={confirmProfile} />}
            {businessCallsShown && <div id="bp-calls" ref={callPanelRef} hidden={!callsOpened} inert={busy || researchBusy}>
              {callPanel !== "unopened" && <OutreachFlow profile={profile} onProfileSaved={setProfile} />}
            </div>}
          </section>
        )}
        {!editing && !inDemo() && (
          <BusinessPhotos key={profile.id} profileId={profile.id} setup={!profile.confirmed} lookNow={!profile.confirmed && !sampleProfile && !replay} />
        )}
        <div className="creative-layout">
          <section aria-labelledby="profile-details">
            {/* the way to change the details sits with the details, not at the bottom of the page */}
            <div className="bp-section-head">
              <h2 id="profile-details">Business details</h2>
              {!editing && <button type="button" className="text-link" disabled={busy || researchBusy || dictating} onClick={() => { setEditing(true); setSaved(false); setError(""); }}>Edit profile</button>}
            </div>
            {editing ? (
              <form onSubmit={confirmProfile}>
                <fieldset className="creative-edit" disabled={busy}>
                  {FIELDS.map(({ key, label, list, max }) => {
                    const value = profile[key];
                    return (
                      <label className="creative-field" key={key}>
                        <span>{label} <Source profile={profile} field={key} /></span>
                        {list || key === "summary" ?
                          <textarea name={key} rows={3} defaultValue={Array.isArray(value) ? value.join("\n") : value} maxLength={list ? undefined : max} /> :
                          <input name={key} defaultValue={String(value ?? "")} maxLength={max} required={key === "name" || (key === "category" && Boolean(value))} />}
                        {list && <small>One per line</small>}
                      </label>
                    );
                  })}
                  <div className="creative-actions">
                    <button className="btn btn-primary">{busy ? "Saving…" : "Save and confirm"}</button>
                    <button className="btn btn-quiet" type="button" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
                  </div>
                </fieldset>
              </form>
            ) : (
              <>
                <dl className="creative-fields">
                  {FIELDS.map(({ key, label }) => {
                    const field = profile[key];
                    const value = Array.isArray(field) ? field.join(", ") : field;
                    return value ? <div key={key}><dt>{label}</dt><dd>{value} <Source profile={profile} field={key} /></dd></div> : null;
                  })}
                  {profile.priceRange && <div><dt>Price range</dt><dd>{priceText(profile.priceRange)} <Source profile={profile} field="priceRange" /></dd></div>}
                  {profile.location?.address && <div><dt>Address</dt><dd>{profile.location.address} <Source profile={profile} field="location" /></dd></div>}
                  {profile.rating && <div><dt>Rating</dt><dd>{profile.rating.value} / 5 · {profile.rating.count.toLocaleString("en-IN")} reviews <Source profile={profile} field="rating" /></dd></div>}
                </dl>
                {(website || maps) && <p className="bp-sources">
                  Read from {website && <a href={website} target="_blank" rel="noreferrer">the business website</a>}
                  {website && maps && " and "}
                  {maps && <a href={maps} target="_blank" rel="noreferrer">the Google Maps listing</a>}
                </p>}
                <MarketChoice profile={profile} onSaved={setProfile} disabled={busy || researchBusy} />
                {contacts && <section aria-labelledby="website-contacts-heading">
                  <h3 id="website-contacts-heading">Public website contacts</h3>
                  <ul>{contacts.emails.map((email) => <li key={email}>{email}</li>)}{contacts.phones.map((phone) => <li key={phone}>{phone}</li>)}</ul>
                  {contactSource && <a href={contactSource} target="_blank" rel="noreferrer">View source</a>}
                </section>}
                {!replay && !guided && <details className="creative-replace">
                  <summary>Use a different business</summary>
                  <LinkForm busy={busy} replay={false} create={(link, mapsLink) => void createProfile(link, mapsLink)} />
                </details>}
              </>
            )}
          </section>
          <aside className="creative-notes" aria-label="Interview and customer voice">
            {guided && interview}
            <section className="profile-receipts" aria-labelledby="customer-voice">
            <h2 id="customer-voice">Customer voice</h2>
            {profile.customerVoice.length === 0 && (maps || replay || sampleProfile ? <p>No verified customer quotes yet.</p> :
              <form className="bp-add-maps" onSubmit={(event) => {
                event.preventDefault();
                const link = String(new FormData(event.currentTarget).get("maps") ?? "").trim();
                if (!isMapsLink(link)) { setError("Paste a Google Maps link (maps.app.goo.gl/… or google.com/maps/…)."); return; }
                const base = profile.website ?? currentWorkspace()?.sourceLink;
                void (base && !isMapsLink(base) ? createProfile(base, link, profile) : createProfile(link, undefined, profile));
              }}>
                <p><b>Add your Google Maps listing</b> and Scout will quote what real customers say, word for word.</p>
                <label className="creative-field"><span className="sr-only">Google Maps link</span>
                  <input name="maps" inputMode="url" placeholder="maps.app.goo.gl/…" maxLength={500} required />
                </label>
                <MapsHelp />
                <button className="btn btn-quiet" disabled={busy}>Bring in reviews</button>
              </form>)}
            {profile.customerVoice.map((theme, i) => (
              <section key={i}>
                <h3>{theme.theme}</h3>
                {theme.quotes.map((quote, j) => (
                  <figure key={j}>
                    <blockquote>“{quote.text}”</blockquote>
                    <figcaption>{quote.source}</figcaption>
                  </figure>
                ))}
              </section>
            ))}
            </section>
            {!guided && interview}
          </aside>
        </div>
        </>
      )}
      {profile !== undefined && currentWorkspace() && !inDemo() && !editing && <GeneratedReels />}
      {profile !== undefined && !inDemo() && !editing && <MemoryBook />}
      </div>
    </WorkflowShell>
  );
}
