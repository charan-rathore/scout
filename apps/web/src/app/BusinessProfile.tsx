import { useCallback, useEffect, useState, type FormEvent } from "react";
import { play } from "../lib/sound";
import { ProfileEditInput, ProfileLinkInput, type BusinessProfile } from "@scout/contracts";
import { api, type Health, type WebsiteContacts } from "../lib/api";
import { currentWorkspace } from "../lib/accounts";
import { publicSource, readResearchLocation, setupDestination } from "../lib/workflow";
import { WorkflowShell } from "./WorkflowShell";
import { MarketChoice } from "./MarketChoice";
import MemoryBook from "./MemoryBook";
import BusinessPhotos from "./BusinessPhotos";
import { readMoveIntent } from "../lib/move-reel";
import { inDemo } from "./AccountGate";
import { usePhone, useRailLayout } from "../lib/phone";
import { Interview } from "./Interview";
import { PROFILE_FIELDS, ProfileInputs, profileChanges } from "./ProfileDetails";
import { ShopDetails } from "./ShopDetails";
import SetupSteps, { useShopStreet } from "./SetupSteps";
import { StreetCards } from "../landing/StreetCharts";
import { ScoutLoader } from "./ScoutLoader";
import { MapsHelp } from "./Onboarding";
import { ShopStart } from "./ShopStart";
import { ReadingShop } from "./SetupParts";
import { isMapsLink } from "../lib/onboarding-intent";
import "../styles/profile.css";

const SAMPLE_LINK = "https://masalaandco.example/";
const BUILD_LINES = {
  website: ["Opening the website…", "Reading what the business sells…", "Looking for its Google Maps listing…", "Collecting customer reviews…", "Drafting the profile…"],
  maps: ["Opening the Google Maps listing…", "Reading the rating and reviews…", "Visiting the listing’s website…", "Quoting customers word for word…", "Drafting the profile…"],
  both: ["Opening the website…", "Pinning the Google Maps listing…", "Collecting customer reviews…", "Quoting customers word for word…", "Drafting the profile…"],
} as const;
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

/** After setup, the same cards stay with the profile: what customers say, the reviews against the street, and who is around. */
function ProfileStreet({ profile, enabled }: { profile: BusinessProfile; enabled: boolean }) {
  const street = useShopStreet(profile, enabled);
  if (!street) return null;
  return (
    <section className="bp-street" aria-labelledby="profile-street">
      <div className="bp-section-head"><h2 id="profile-street">Your shop and street</h2></div>
      <div className="su-street sc-sheet">
        <StreetCards report={street} show="customers" />
        <StreetCards report={street} show="place" />
      </div>
    </section>
  );
}

export function BusinessProfilePage() {
  const guided = location.pathname.replace(/\/$/, "") === "/app/onboarding";
  const phone = usePhone();
  const rail = useRailLayout(); // the rail lists Price and stock itself
  const research = readResearchLocation();
  const [health, setHealth] = useState<Health>();
  const [profile, setProfile] = useState<BusinessProfile | null>();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => new URLSearchParams(location.search).has("sourceError")
    ? "Scout couldn’t read your shop’s link. Check it and try again." : "");
  /** What the last read threw; a setup that sent us here with `sourceError` could not read the link. */
  const [cause, setCause] = useState<unknown>(() => new URLSearchParams(location.search).has("sourceError")
    ? { status: 502, code: "provider_unavailable" } : undefined);
  const [saved, setSaved] = useState(false);
  const [contacts, setContacts] = useState<WebsiteContacts | null>(null);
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

  async function createProfile(link: string, mapsLink?: string, keep?: BusinessProfile) {
    setCause(undefined);
    const result = ProfileLinkInput.safeParse(mapsLink ? { link, mapsLink } : { link });
    if (!result.success) {
      setError("Enter a website or Google Maps link up to 500 characters.");
      return;
    }
    if (replay && result.data.link.replace(/\/$/, "") !== SAMPLE_LINK.replace(/\/$/, "")) {
      // This copy of Scout has no live data keys, so it cannot open a real listing. Say that, not something cryptic.
      setError("This copy of Scout is running without its Google Maps key, so it can't read your shop yet. Use the sample to see how the profile works; your link will work once the server's keys are on.");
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
      setProfile(created);
      setEditing(false);
    } catch (e) {
      setError((e as Error).message);
      setCause(e);
    } finally {
      setBusy(false);
      setBuilding(undefined);
    }
  }

  async function confirmProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    const update = { ...profileChanges(new FormData(event.currentTarget), profile), confirmed: true };
    const result = ProfileEditInput.safeParse(update);
    if (!result.success) {
      const field = PROFILE_FIELDS.find(({ key }) => key === result.error.issues[0]?.path[0]);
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

  async function saveSingleField(update: ProfileEditInput) {
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      setProfile(await api.editProfile(update));
      play("done");
      setSaved(true);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openMemory() {
    const el = document.getElementById("memory");
    if (el instanceof HTMLDetailsElement) {
      el.open = true;
      el.scrollIntoView({ block: "start" });
    }
  }

  const nextPage = guided ? setupDestination() : "/app";
  const nextLabel = nextPage.startsWith("/app/outreach") ? "business calls" : nextPage.startsWith("/app/storyboard") ? "storyboard" : "research";
  const returnToJourney = guided && (nextLabel !== "research" || Boolean(research) || readMoveIntent());
  // A new business is walked through setup one step at a time; the full profile page is for afterwards.
  // No profile yet: the one question is which shop this is. It stays in the page while the shop is read.
  if (guided && profile === null && !inDemo()) {
    return (
      <WorkflowShell page="onboarding" research={research}>
        <div className="bp-page shop-main">
          {replay && <p className="creative-replay">Replay sample · Fictional business and customer reviews.</p>}
          {building && <ReadingShop from={building} sample={replay} />}
          <div hidden={Boolean(building)}>
            <ShopStart busy={busy} replay={replay} error={error} cause={cause} saved={replay ? undefined : currentWorkspace()?.sourceLink ?? undefined}
              create={(link, mapsLink) => void createProfile(link, mapsLink)} sample={() => void createProfile(SAMPLE_LINK)} />
          </div>
        </div>
      </WorkflowShell>
    );
  }
  if (guided && profile && !profile.confirmed && !building && !inDemo()) {
    return (
      <WorkflowShell page="onboarding" research={research}>
        <div className="bp-page">
          {(replay || sampleProfile) && <p className="creative-replay">Replay sample · Fictional business and customer reviews.</p>}
          {!!error && <p className="creative-error" role="alert">{error}</p>}
          <SetupSteps key={profile.id} profile={profile} lookNow={!replay && !sampleProfile} readStreet={replay || !sampleProfile} nextPage={nextPage}
            onProfile={setProfile} onRefresh={refreshProfile} />
        </div>
      </WorkflowShell>
    );
  }

  const demo = inDemo();
  const showReplayChip = Boolean(replay || sampleProfile);
  const metaParts = profile ? [
    profile.category,
    profile.location?.city,
    profile.rating ? `${profile.rating.value} of 5` : undefined,
  ].filter(Boolean).join(" · ") : "";

  return (
    <WorkflowShell
      page={guided && !profile?.confirmed ? "onboarding" : "profile"}
      research={research}
      title={!guided ? "Your shop" : undefined}
      tag={!guided && showReplayChip ? <span className="page-chip">Replay: sample</span> : undefined}
    >
      <div className={profile ? "bp-page bp-shop" : "bp-page"}>
      {!phone && !guided && (
        <div className="page-head">
          <h1>Your shop</h1>
          <div>
            {showReplayChip && <span className="page-chip">Replay: sample</span>}
          </div>
        </div>
      )}
      {guided && !profile && (
        <div className="creative-intro">
          <div>
            <h1>Set up your <em>business profile</em></h1>
            <p>Start with a business website or Google Maps link.</p>
          </div>
        </div>
      )}
      {profile && (
        <div className="shop-head">
          <div className="shop-head-main">
            <h2 className="shop-name">{profile.name}</h2>
            <div className="shop-sub">
              <span className={profile.confirmed ? "creative-tag creative-verified" : "creative-tag"}>
                {profile.confirmed ? "Confirmed" : "Not checked yet"}
              </span>
              {metaParts && <p className="shop-meta">{metaParts}</p>}
            </div>
          </div>
          <div className="bp-head-end">
            {returnToJourney && profile.confirmed && !editing && !building &&
              <a className="btn btn-primary" href={nextPage}>Continue to {nextLabel} <span aria-hidden="true">→</span></a>}
            {!guided && !profile.confirmed && !editing && !building && !demo &&
              <a className="btn btn-primary" href="/app/onboarding">Finish setup <span aria-hidden="true">→</span></a>}
          </div>
        </div>
      )}
      {!rail && !demo && !guided && !profile && <a className="shop-offer text-link" href="/app/offer">Price and stock offer</a>}
      {showReplayChip && <p className="creative-replay">Replay sample · Fictional business and customer reviews.</p>}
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
        <div className="shop-grid creative-layout">
          <div className="shop-main">
            {!editing && !demo && (
              <BusinessPhotos key={profile.id} profileId={profile.id} setup={false} shop lookNow={!profile.confirmed && !sampleProfile && !replay} />
            )}
            {editing ? (
              <section className="shop-edit-card" aria-labelledby="profile-details">
                <div className="bp-section-head">
                  <h2 id="profile-details">Edit business details</h2>
                </div>
                <form onSubmit={confirmProfile}>
                  <fieldset className="creative-edit" disabled={busy}>
                    <ProfileInputs profile={profile} />
                    <div className="creative-actions">
                      <button className="btn btn-primary">{busy ? "Saving…" : "Save and confirm"}</button>
                      <button className="text-link" type="button" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
                    </div>
                  </fieldset>
                </form>
              </section>
            ) : (
              <>
                <ShopDetails
                  profile={profile}
                  busy={busy}
                  readOnly={demo}
                  onSaveField={saveSingleField}
                  onEditAll={() => { setEditing(true); setSaved(false); setError(""); }}
                  onError={setError}
                />
                {(website || maps) && <p className="bp-sources">
                  Read from {website && <a href={website} target="_blank" rel="noreferrer">the business website</a>}
                  {website && maps && " and "}
                  {maps && <a href={maps} target="_blank" rel="noreferrer">the Google Maps listing</a>}
                </p>}
                {rail && !demo && (
                  <p className="shop-memory-link">
                    <a className="text-link" href="#memory" onClick={openMemory}>Scout’s memory</a>
                  </p>
                )}
              </>
            )}
          </div>
          <aside className="shop-side creative-notes" aria-label="What customers say and interview">
            <section className="shop-voice" aria-labelledby="customer-voice">
              <h2 id="customer-voice">What customers say</h2>
              {profile.customerVoice.length === 0 && (maps || replay || sampleProfile ? <p className="shop-empty-note">No verified customer quotes yet.</p> :
                <form className="shop-quote bp-add-maps" onSubmit={(event) => {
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
              <div className="shop-quotes">
                {profile.customerVoice.flatMap((theme, i) =>
                  theme.quotes.map((quote, j) => (
                    <figure className="shop-quote" key={`${i}-${j}`}>
                      <div className={theme.sentiment === "positive" ? "shop-quote-head is-praise" : "shop-quote-head"}>
                        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                          {theme.sentiment === "positive"
                            ? <path d="M8 13.5S2.2 9.8 2.2 5.9A3.1 3.1 0 0 1 8 4.2a3.1 3.1 0 0 1 5.8 1.7c0 3.9-5.8 7.6-5.8 7.6Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
                            : <path d="M2.5 3.5h11v7.5H6l-3.5 2.5V3.5Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />}
                        </svg>
                        <span>{quote.source.split(",")[0]} · {theme.theme}</span>
                      </div>
                      <blockquote>“{quote.text}”</blockquote>
                      <figcaption>{quote.source}{showReplayChip ? " · sample" : ""}</figcaption>
                    </figure>
                  )),
                )}
              </div>
            </section>
            {!rail && !demo && !guided && !editing && (
              <nav className="shop-tools" aria-label="Shop tools">
                <a className="shop-tool-row" href="/app/outreach">
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5.5 3.5h3l1.3 3.4-1.8 1.3a10 10 0 0 0 3.8 3.8l1.3-1.8 3.4 1.3v3a1.5 1.5 0 0 1-1.6 1.5A12.5 12.5 0 0 1 4 5.1 1.5 1.5 0 0 1 5.5 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
                  <span>Business calls</span>
                  <svg className="shop-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </a>
                <a className="shop-tool-row" href="/app/offer">
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10.5 3.5H4.5v6l6.8 6.8a1.5 1.5 0 0 0 2.1 0l3.9-3.9a1.5 1.5 0 0 0 0-2.1L10.5 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><circle cx="7.5" cy="7.5" r="1" fill="currentColor" /></svg>
                  <span>Price and stock offer</span>
                  <svg className="shop-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </a>
                <a className="shop-tool-row" href="#memory" onClick={openMemory}>
                  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M4 8.5 5.3 4h9.4L16 8.5M4.5 8.5v7.5h11V8.5M8 16v-4h4v4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /></svg>
                  <span>Scout’s memory</span>
                  <svg className="shop-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3.5L10.5 8L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </a>
              </nav>
            )}
            {!guided && !demo && <Interview key={profile.id} onApplied={refreshProfile} />}
          </aside>
        </div>
      )}
      {profile && !building && !editing && !demo && (
        <div className="shop-extras">
          <MarketChoice profile={profile} onSaved={setProfile} disabled={busy} />
          {contacts && <section className="shop-contacts" aria-labelledby="website-contacts-heading">
            <h3 id="website-contacts-heading">Public website contacts</h3>
            <ul>{contacts.emails.map((email) => <li key={email}>{email}</li>)}{contacts.phones.map((item) => <li key={item}>{item}</li>)}</ul>
            {contactSource && <a href={contactSource} target="_blank" rel="noreferrer">View source</a>}
          </section>}
          {!replay && !guided && <details className="creative-replace">
            <summary>Use a different business</summary>
            <LinkForm busy={busy} replay={false} create={(link, mapsLink) => void createProfile(link, mapsLink)} />
          </details>}
        </div>
      )}
      {profile?.confirmed && !building && !editing && !demo && <ProfileStreet key={profile.id} profile={profile} enabled={replay || !sampleProfile} />}
      {profile !== undefined && !demo && !editing && <MemoryBook />}
      </div>
    </WorkflowShell>
  );
}
