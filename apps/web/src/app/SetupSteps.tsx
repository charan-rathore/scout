import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ProfileEditInput, type BusinessProfile, type StreetReport, type WeeklyMove } from "@scout/contracts";
import { currentAccountType, currentWorkspace } from "../lib/accounts";
import { api, type InterviewInfo } from "../lib/api";
import { guideCaption, type PhotoFacts, type StepFacts } from "../lib/guide";
import { play } from "../lib/sound";
import BusinessPhotos from "./BusinessPhotos";
import { Interview, QUESTIONS } from "./Interview";
import { sameShop, streetQuery } from "./setup-street";
import { mapEmbedUrl } from "../landing/LiveMap";
import { recallWhere, remember } from "../landing/shop-memory";
import { SourceMark } from "../landing/SourceMark";
import { StreetCards } from "../landing/StreetCharts";
import { median } from "../landing/street-viz";
import { GuideButton } from "./Onboarding";
import { SayBubble } from "./SetupParts";
import type { Guide } from "./useGuide";
import { useStepsGuide } from "./useStepsGuide";
import { PROFILE_FIELDS, ProfileInputs, priceText, profileChanges, SOURCE_LABEL } from "./ProfileDetails";
import "../styles/move-card.css";
import "../styles/setup.css";

const STEPS = [
  { id: "photos", label: "Photos", short: "Photos", title: "Show me your shop" },
  { id: "call", label: "Quick call", short: "Quick call", title: "A 3 minute call" },
  { id: "details", label: "Your details", short: "Check", title: "Is this right?" },
] as const;
type Step = (typeof STEPS)[number]["id"];
const BACK: Record<Step, string> = { photos: "", call: "Back to photos", details: "Back to the call" };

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
  /** The field being fixed; the whole form opens with the cursor in it. */
  const [editing, setEditing] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [callAvailable, setCallAvailable] = useState<boolean>();
  const [sampleCall, setSampleCall] = useState(false);
  const [onCall, setOnCall] = useState(false);
  const [photos, setPhotos] = useState<PhotoFacts>();
  const root = useRef<HTMLDivElement>(null);
  const editForm = useRef<HTMLFormElement>(null);
  // Only when a field is opened: a re-render must not pull focus back from the field the owner moved to.
  useEffect(() => { if (editing !== undefined) editForm.current?.querySelector<HTMLElement>(`[name="${editing}"]`)?.focus(); }, [editing]);
  const street = useShopStreet(profile, readStreet);
  const interviewed = profile.sources.some(({ kind }) => kind === "interview");
  const at = STEPS.findIndex(({ id }) => id === step);
  const current = STEPS[at]!;

  const go = useCallback((next: Step) => {
    const url = new URL(location.href);
    url.searchParams.set("step", next);
    history.replaceState(null, "", url);
    setStep(next);
    setEditing(undefined);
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
    if (!Object.keys(changes).length) { setEditing(undefined); return; }
    void save(changes, (saved) => {
      onProfile(saved);
      setBusy(false);
      setEditing(undefined);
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
    root, step, facts, editing: editing !== undefined, onCall, lang,
    accountType: currentAccountType() ?? undefined,
    onNext: go,
    onEdit: () => setEditing("name"),
    onConfirm: confirmByVoice,
  });
  const primaryNext = step === "call" && (interviewed || callAvailable === false);

  return (
    <div className="su" ref={root} data-step={step}>
      <div className="su-main">
        <ol className="su-steps" aria-label="Setup steps">
          {STEPS.map(({ id, label }, i) => (
            <li key={id}>
              <button type="button" aria-label={label} data-done={i <= at || undefined} aria-current={id === step ? "step" : undefined} onClick={() => go(id)} />
            </li>
          ))}
        </ol>
        <div className="su-at">
          <p>Step {at + 1} of {STEPS.length} · {current.short}</p>
          {!onCall && guide.available !== false && !guide.view && !guide.note &&
            <span style={guide.available ? undefined : { visibility: "hidden" }}><GuideButton guide={guide} idle={lang === "hi-IN" ? "बोलकर आगे बढ़िए" : "Guide me by voice"} /></span>}
        </div>
        {!onCall && <GuideBar guide={guide} lang={lang} />}
        {!onCall && <h1>{current.title}</h1>}
        {error && <p className="creative-error" role="alert">{error}</p>}

        <div className="su-card" key={step}>
          {step === "photos" && <BusinessPhotos key={profile.id} profileId={profile.id} setup flow lookNow={lookNow} onFacts={setPhotos} />}

          {step === "call" && (
            <div className={onCall ? "su-call is-on-call" : "su-call"}>
              <Interview key={profile.id} primary onApplied={onRefresh} onAvailability={onAvailability} onBusy={setOnCall} onFinished={toDetails} />
              {!onCall && (
                <section className="su-asks" aria-labelledby="su-asks-title">
                  <h2 id="su-asks-title">Scout will ask</h2>
                  <ul>{QUESTIONS.map((question) => <li key={question}>{question}</li>)}</ul>
                </section>
              )}
            </div>
          )}

          {step === "details" && (
            <section aria-label="Your details">
              {interviewed && <p className="su-why">Includes what you told Scout on the call.</p>}
              {editing !== undefined ? (
                <form onSubmit={saveEdits} ref={editForm}>
                  <fieldset className="creative-edit" disabled={busy}>
                    <ProfileInputs profile={profile} />
                    <div className="shop-actions">
                      <button className="btn btn-primary">{busy ? "Saving…" : "Save changes"}</button>
                      <button className="text-link" type="button" onClick={() => { setEditing(undefined); setError(""); }}>Cancel</button>
                    </div>
                  </fieldset>
                </form>
              ) : (
                <>
                  <DetailRows profile={profile} busy={busy} onEdit={setEditing} />
                  {profile.location?.address && <ShopMap name={profile.name} address={profile.location.address} mapsUrl={profile.mapsUrl} />}
                </>
              )}
            </section>
          )}
        </div>

        {street && step !== "photos" && editing === undefined && !onCall && (
          <div className="su-street sc-sheet" data-guide={step === "call" ? "reviews" : "street"} aria-label={step === "call" ? "What your reviews say" : "Your street"} role="group">
            <StreetCards report={street} show={step === "call" ? "customers" : "place"} />
          </div>
        )}

        {!(step === "details" && editing !== undefined) && (
          <footer className="su-foot">
            {step === "photos" && (
              <button type="button" className={photos?.picked === 0 ? "btn btn-quiet" : "btn btn-primary"} data-guide="next" onClick={() => go("call")}>
                {photos?.picked === 0 ? "Next, without photos" : "Next"}
              </button>
            )}
            {step === "call" && (primaryNext
              ? <button type="button" className="btn btn-primary" data-guide="next" onClick={toDetails}>Check your details</button>
              : <button type="button" className="text-link su-skip" data-guide="next" onClick={toDetails}>Skip the call</button>)}
            {step === "details" && (
              <button type="button" className="btn btn-primary" data-guide="next" disabled={busy} onClick={confirm}>
                {busy ? "Saving…" : "Yes, this is my shop"}
              </button>
            )}
            {at > 0
              ? <button type="button" className="text-link su-back" onClick={() => go(STEPS[at - 1]!.id)}>{BACK[step]}</button>
              : currentWorkspace() ? <a className="text-link su-back" href="/app/account/business">Not your shop?</a> : null}
          </footer>
        )}
      </div>
      {step !== "details" && <SetupKnows profile={profile} />}
    </div>
  );
}

/** Scout under the step's number while it is talking; before that the pill beside the number starts it. */
function GuideBar({ guide, lang }: { guide: Guide; lang: "hi-IN" | "en-IN" }) {
  const { view } = guide;
  if (guide.available === false || (!view && !guide.note)) return null;
  const say = view ? view.error || guideCaption(view, lang) : guide.note;
  return (
    <div className="su-guide">
      <SayBubble look={view ? "scan" : undefined} live><p lang={lang === "hi-IN" ? "hi" : "en"}>{say}</p></SayBubble>
      <GuideButton guide={guide} idle={lang === "hi-IN" ? "बोलकर आगे बढ़िए" : "Guide me by voice"} />
    </div>
  );
}

/** What Scout has, one ruled row each, in the order an owner checks it. Every row it can change says Edit. */
function DetailRows({ profile, busy, onEdit }: { profile: BusinessProfile; busy: boolean; onEdit: (field: string) => void }) {
  const list = (items: string[]) => items.join(", ");
  const rows: Array<[label: string, value: string | undefined, source: string, edit?: string]> = [
    ["Shop", profile.name, "name", "name"],
    ["Where", profile.location?.address, "location"],
    ["Sells", list(profile.offerings), "offerings", "offerings"],
    ["Tone", profile.tone, "tone", "tone"],
    ["Customers", profile.audience, "audience", "audience"],
    ["Languages", list(profile.languages), "languages", "languages"],
    ["Category", profile.category, "category", "category"],
    ["About", profile.summary, "summary", "summary"],
    ["Rivals", list(profile.competitors), "competitors", "competitors"],
    ["Price range", priceText(profile.priceRange), "priceRange"],
    ["Rating", profile.rating && `${profile.rating.value} / 5 · ${profile.rating.count.toLocaleString("en-IN")} reviews`, "rating"],
  ];
  return (
    <dl className="su-rows" data-guide="edit">
      {rows.map(([label, value, field, edit]) => {
        if (!value) return null;
        const source = profile.fieldSources[field];
        return (
          <div key={label}>
            <dt>{label}{source && <small>{SOURCE_LABEL[source]}</small>}</dt>
            <dd>{value}</dd>
            {edit && <dd className="su-row-edit"><button type="button" className="text-link" aria-label={`Edit ${label.toLowerCase()}`} disabled={busy} onClick={() => onEdit(edit)}>Edit</button></dd>}
          </div>
        );
      })}
    </dl>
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

/** Beside the photos and the call on a wide screen: what Scout already has, so the owner only checks it later. */
function SetupKnows({ profile }: { profile: BusinessProfile }) {
  const rows: Array<[string, string | undefined, string]> = [
    ["Shop", profile.name, "name"],
    ["Where", profile.location?.address ?? profile.location?.city, "location"],
    ["Sells", profile.offerings.slice(0, 4).join(", "), "offerings"],
    ["Rating", profile.rating && `${profile.rating.value.toFixed(1)} of 5 from ${profile.rating.count.toLocaleString("en-IN")} reviews`, "rating"],
  ];
  const sample = profile.sources.some(({ mode }) => mode === "replay");
  return (
    <aside className="su-knows" aria-labelledby="su-knows-title">
      <h2 id="su-knows-title">What Scout knows so far</h2>
      <dl>
        {rows.map(([label, value, field]) => {
          const source = profile.fieldSources[field];
          return (
            <div key={label}>
              <dt>{label}</dt><dd>{value || "Scout will ask"}</dd>
              {value && (sample || source) && <dd className="su-knows-from">{sample ? "sample" : SOURCE_LABEL[source!]}</dd>}
            </div>
          );
        })}
      </dl>
    </aside>
  );
}
