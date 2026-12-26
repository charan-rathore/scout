import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ProfileEditInput, type BusinessProfile, type StreetReport, type WeeklyMove } from "@scout/contracts";
import { currentAccountType, currentWorkspace } from "../lib/accounts";
import { api, type InterviewInfo } from "../lib/api";
import { guideCaption, type PhotoFacts, type StepFacts } from "../lib/guide";
import { play } from "../lib/sound";
import BusinessPhotos from "./BusinessPhotos";
import { Interview } from "./Interview";
import { sameShop, streetQuery } from "./setup-street";
import { mapEmbedUrl } from "../landing/LiveMap";
import { recallWhere, remember } from "../landing/shop-memory";
import { SourceMark } from "../landing/SourceMark";
import { StreetCards } from "../landing/StreetCharts";
import { median } from "../landing/street-viz";
import { Bird } from "../landing/Bird";
import { GuideButton } from "./Onboarding";
import type { Guide } from "./useGuide";
import { useStepsGuide } from "./useStepsGuide";
import { PROFILE_FIELDS, ProfileFacts, ProfileInputs, profileChanges } from "./ProfileDetails";
import "../styles/move-card.css";
import "../styles/setup.css";

const STEPS = [
  { id: "photos", label: "Photos" },
  { id: "call", label: "Quick call" },
  { id: "details", label: "Your details" },
] as const;
type Step = (typeof STEPS)[number]["id"];

/** The step is kept in the address, so a reload comes back to it. */
const stepFromAddress = (): Step => STEPS.find(({ id }) => id === new URLSearchParams(location.search).get("step"))?.id ?? "photos";

/**
 * The shop's street, for the cards under steps 2 and 3. A lookup made on the home page before signing up is used as it is;
 * otherwise the shop is read once, in the background, while the owner picks photos. Anything that fails, or comes back for
 * a different shop, shows nothing: setup never waits on it.
 */
export function useShopStreet(profile: BusinessProfile, enabled: boolean): StreetReport | undefined {
  const [report, setReport] = useState<StreetReport>();
  const query = enabled ? streetQuery(profile) : undefined;
  useEffect(() => {
    if (!query) return;
    const kept = recallWhere<StreetReport, WeeklyMove>((r) => sameShop(r, profile));
    if (kept) { setReport(kept.report); return; }
    let live = true;
    api.weeklyMove(query).then((found) => {
      if (!live || !sameShop(found.report, profile)) return;
      remember({ query, at: Date.now(), report: found.report, move: found.move });
      setReport(found.report);
    }, () => undefined);
    return () => { live = false; };
    // The call adds to the profile, not to where the shop is: only a new place is worth a new read.
  }, [query, profile.mapsUrl]);
  return report;
}

/** A new business, one thing at a time: its photos, a short call, then a check of what Scout has. */
export default function SetupSteps({ profile, lookNow, readStreet, nextPage, onProfile, onRefresh }: {
  profile: BusinessProfile;
  /** Look online for photos without being asked. */
  lookNow: boolean;
  /** Read the shop's street for the cards under steps 2 and 3. Off for a sample profile on a live server. */
  readStreet: boolean;
  /** Where confirming the details leads. */
  nextPage: string;
  onProfile: (profile: BusinessProfile) => void;
  /** Reloads the profile after the call has added to it. Must be stable. */
  onRefresh: () => void;
}) {
  const [step, setStep] = useState(stepFromAddress);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [callAvailable, setCallAvailable] = useState<boolean>();
  const [sampleCall, setSampleCall] = useState(false);
  const [onCall, setOnCall] = useState(false);
  const [photos, setPhotos] = useState<PhotoFacts>();
  const root = useRef<HTMLDivElement>(null);
  const street = useShopStreet(profile, readStreet);
  const interviewed = profile.sources.some(({ kind }) => kind === "interview");
  const at = STEPS.findIndex(({ id }) => id === step);

  const go = useCallback((next: Step) => {
    const url = new URL(location.href);
    url.searchParams.set("step", next);
    history.replaceState(null, "", url);
    setStep(next);
    setEditing(false);
    setError("");
    setOnCall(false);
    scrollTo({ top: 0 });
  }, []);
  const toDetails = useCallback(() => go("details"), [go]);
  const onAvailability = useCallback((available: boolean, info: InterviewInfo) => {
    setCallAvailable(available);
    setSampleCall(info.mode === "replay");
  }, []);

  async function save(update: ProfileEditInput, then: (saved: BusinessProfile) => void) {
    const result = ProfileEditInput.safeParse(update);
    if (!result.success) {
      const field = PROFILE_FIELDS.find(({ key }) => key === result.error.issues[0]?.path[0]);
      setError(`Check ${field?.label.toLowerCase() ?? "the profile"}: ${result.error.issues[0]?.message}`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      // Send `update`, not `result.data`: Zod fills empty lists into a partial, and the server saves every field it receives.
      then(await api.editProfile(update));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  function saveEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = profileChanges(new FormData(event.currentTarget), profile);
    if (!Object.keys(changes).length) { setEditing(false); return; }
    void save(changes, (saved) => {
      onProfile(saved);
      setBusy(false);
      setEditing(false);
    });
  }

  const confirm = () => void save({ confirmed: true }, () => {
    play("done");
    guide.finish();
    location.assign(nextPage);
  });

  /** The same, said aloud: the page changes once Scout has answered, or after a few seconds if that never comes. */
  const confirmByVoice = () => new Promise<(() => void) | undefined>((resolve) => {
    void save({ confirmed: true }, () => {
      play("done");
      let gone = false;
      const leave = () => {
        if (gone) return;
        gone = true;
        guide.finish();
        location.assign(nextPage);
      };
      setTimeout(leave, 8000);
      resolve(leave);
    }).then(() => resolve(undefined));
  });

  const rated = street?.rivals.flatMap((rival) => (rival.rating ? [rival.rating.value] : [])) ?? [];
  const facts: StepFacts = {
    photos,
    call: interviewed || callAvailable !== undefined ? { available: callAvailable !== false, sample: sampleCall, done: interviewed } : undefined,
    map: Boolean(profile.location?.address),
    rating: profile.rating,
    street: street && { reviewsRead: street.reviewsRead, nearby: street.rivals.length, middle: median(rated) },
  };
  const lang = currentWorkspace()?.language ?? "hi-IN";
  const guide = useStepsGuide({
    root, step, facts, editing, onCall, lang,
    accountType: currentAccountType() ?? undefined,
    onNext: go,
    onEdit: () => setEditing(true),
    onConfirm: confirmByVoice,
  });

  return (
    <div className="su" ref={root}>
      <header className="su-head">
        <h1>{profile.name}</h1>
        <p>{[profile.category, profile.location?.city].filter(Boolean).join(" · ")}</p>
      </header>

      <div className="su-body">
      <div className="su-main">
      <ol className="su-steps" aria-label="Setup steps">
        {STEPS.map(({ id, label }, i) => (
          <li key={id} data-done={i < at || undefined}>
            <button type="button" aria-current={id === step ? "step" : undefined} onClick={() => go(id)}>
              <span aria-hidden="true">{i < at ? "✓" : i + 1}</span><b className="su-step-label">{label}</b>
            </button>
          </li>
        ))}
      </ol>

      {!onCall && <GuideBar guide={guide} lang={lang} />}

      {error && <p className="creative-error" role="alert">{error}</p>}

      <div className="su-card" key={step}>
        {step === "photos" && <BusinessPhotos key={profile.id} profileId={profile.id} setup lookNow={lookNow} onFacts={setPhotos} />}

        {step === "call" && (
          <div className="su-call">
            <Interview key={profile.id} primary onApplied={onRefresh} onAvailability={onAvailability} onBusy={setOnCall} onFinished={toDetails} />
            <ul className="su-asks" aria-label="What Scout asks on the call">
              <li>What do you sell?</li>
              <li>Who buys it?</li>
              <li>Who do you compete with?</li>
              <li>Which languages do your customers speak?</li>
            </ul>
          </div>
        )}

        {step === "details" && (
          <section aria-labelledby="su-details-title">
            <div className="bp-section-head">
              <h2 id="su-details-title">Is this right?</h2>
              {!editing && <button type="button" className="text-link" data-guide="edit" disabled={busy} onClick={() => setEditing(true)}>Edit details</button>}
            </div>
            <p className="su-why">{interviewed ? "Includes what you told Scout on the call. " : ""}Your reels are written from these, so fix anything that’s off.</p>
            {!editing && profile.location?.address && <ShopMap name={profile.name} address={profile.location.address} mapsUrl={profile.mapsUrl} />}
            {editing ? (
              <form onSubmit={saveEdits}>
                <fieldset className="creative-edit" disabled={busy}>
                  <ProfileInputs profile={profile} />
                  <div className="creative-actions">
                    <button className="btn btn-primary">{busy ? "Saving…" : "Save changes"}</button>
                    <button className="text-link" type="button" onClick={() => { setEditing(false); setError(""); }}>Cancel</button>
                  </div>
                </fieldset>
              </form>
            ) : <ProfileFacts profile={profile} />}
          </section>
        )}
      </div>

      {street && step !== "photos" && !editing && (
        <div className="su-street sc-sheet" data-guide={step === "call" ? "reviews" : "street"} aria-label={step === "call" ? "What your reviews say" : "Your street"} role="group">
          <StreetCards report={street} show={step === "call" ? "customers" : "place"} />
        </div>
      )}

      <footer className="su-foot">
        {at > 0
          ? <button type="button" className="text-link" onClick={() => go(STEPS[at - 1]!.id)}>← {STEPS[at - 1]!.label}</button>
          : currentWorkspace() ? <a className="text-link" href="/app/account/business">Not your shop?</a> : <span />}
        {step === "photos" && <button type="button" className="btn btn-primary btn-lg" data-guide="next" onClick={() => go("call")}>Next <span aria-hidden="true">→</span></button>}
        {step === "call" && (interviewed || callAvailable === false
          ? <button type="button" className="btn btn-primary btn-lg" data-guide="next" onClick={toDetails}>Check your details <span aria-hidden="true">→</span></button>
          : <button type="button" className="text-link" data-guide="next" onClick={toDetails}>Skip the call</button>)}
        {step === "details" && !editing && (
          <button type="button" className="btn btn-primary btn-lg" data-guide="next" disabled={busy} onClick={confirm}>
            {busy ? "Saving…" : "Yes, continue"} <span aria-hidden="true">→</span>
          </button>
        )}
      </footer>
      </div>
      <SetupKnows profile={profile} interviewed={interviewed} />
      </div>
    </div>
  );
}

/** Scout beside the steps: what it is saying, and the button that starts or ends the call. */
function GuideBar({ guide, lang }: { guide: Guide; lang: "hi-IN" | "en-IN" }) {
  if (guide.available === false) return null;
  const hi = lang === "hi-IN";
  const { view } = guide;
  const say = view ? view.error || guideCaption(view, lang)
    : guide.note || (hi ? "मैं हर step बोलकर समझा सकती हूँ।" : "I can talk you through each step.");
  return (
    // The row keeps its place while the server is asked about voice, so the card doesn't jump.
    <div className="su-guide" style={guide.available ? undefined : { visibility: "hidden" }}>
      <Bird size={56} tile={false} look={view ? "scan" : undefined} title="Scout" />
      {/* A live caption keeps one box however long Scout talks, and isn't read out twice by a screen reader. */}
      <div className="su-guide-say" lang={hi ? "hi" : "en"} aria-live={view ? "off" : "polite"}><div><p>{say}</p></div></div>
      <GuideButton guide={guide} idle={hi ? "बोलकर आगे बढ़िए" : "Guide me by voice"} />
    </div>
  );
}

/** Where Scout thinks the shop is, so a wrong listing is caught before any reel is made from it. */
function ShopMap({ name, address, mapsUrl }: { name: string; address: string; mapsUrl?: string }) {
  return (
    <figure className="su-map" data-guide="map">
      <iframe title={`Map of ${name}`} src={mapEmbedUrl(`${name}, ${address}`, 17)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      {mapsUrl && <figcaption><SourceMark of="maps" /><a href={mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a></figcaption>}
    </figure>
  );
}

/**
 * What Scout knows so far, beside the step: it fills in from the listing, the photos and the call, so the owner sees
 * Scout building the profile and only has to check it, not type it.
 */
function SetupKnows({ profile, interviewed }: { profile: BusinessProfile; interviewed: boolean }) {
  const rows: Array<[string, string | undefined]> = [
    ["Sells", profile.offerings.slice(0, 4).join(", ") || undefined],
    ["Customers", profile.audience],
    ["Rating", profile.rating ? `${profile.rating.value.toFixed(1)}★ from ${profile.rating.count.toLocaleString("en-IN")} reviews` : undefined],
    ["Where", profile.location?.address ?? profile.location?.city],
    ["Languages", profile.languages.join(", ") || undefined],
    ["Rivals", profile.competitors.slice(0, 3).join(", ") || undefined],
  ];
  const known = rows.filter(([, v]) => v).length;
  const voice = profile.customerVoice[0];
  return (
    <aside className="su-knows" aria-label="What Scout knows so far">
      <div className="su-knows-head">
        <span className="su-knows-mark" aria-hidden="true">{profile.name.trim().charAt(0).toUpperCase()}</span>
        <div>
          <b>{profile.name}</b>
          <small>{[profile.category, profile.location?.city].filter(Boolean).join(" · ") || "Category and city still to find"}</small>
        </div>
      </div>
      <div className="su-knows-meter" role="img" aria-label={`${known} of ${rows.length} details known`}>
        <span style={{ width: `${Math.round((known / rows.length) * 100)}%` }} />
      </div>
      <p className="su-knows-note">{known} of {rows.length} details found{interviewed ? ", including your call" : ". The call fills in the rest"}.</p>
      <dl className="su-knows-list">
        {rows.map(([k, v]) => (
          <div key={k} className={v ? undefined : "is-missing"}><dt>{k}</dt><dd>{v ?? "Scout will ask"}</dd></div>
        ))}
      </dl>
      {voice?.quotes[0] && (
        <blockquote className="su-knows-quote">“{voice.quotes[0].text}”<cite>{voice.theme}</cite></blockquote>
      )}
    </aside>
  );
}
