import { useEffect, useRef, useState, type FormEvent } from "react";
import { play } from "../lib/sound";
import { StoryboardInput, type BusinessProfile, type InvestigationView, type Storyboard, type StoryClaim, type StoryShot } from "@scout/contracts";
import { api, type Health } from "../lib/api";
import { currentAccountType, currentWorkspace } from "../lib/accounts";
import { publicSource, readResearchLocation, workflowHref } from "../lib/workflow";
import { readFromMove } from "../lib/move-reel";
import { WorkflowShell } from "./WorkflowShell";
import { DownloadStoryboard, ShotImage, useStoryboardImages } from "./StoryboardImages";
import { RenderPanel } from "./RenderPanel";
import { StoryboardPlayer } from "./StoryboardPlayer";
import "../styles/storyboard.css";

const BEAT: Record<StoryShot["beat"], string> = {
  hook: "Hook", problem: "Problem", product: "Product", proof: "Proof", offer: "Offer", cta: "Call to action",
};
type Context = { health: Health; profile: BusinessProfile | null; view: InvestigationView };

function ClaimSource({ claim, view, profile }: { claim: StoryClaim; view: InvestigationView; profile: BusinessProfile | null }) {
  const evidence = view.evidence.find(({ id }) => id === claim.evidenceId);
  const reviews = profile?.customerVoice.flatMap((theme) => theme.quotes) ?? [];
  const normalise = (text: string) => text.toLowerCase().normalize("NFKC").replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
  const fragments = claim.quote.split(/…|\.{3}/).map(normalise).filter(Boolean);
  const review = reviews.find(({ text }) => {
    let rest = normalise(text);
    return fragments.length > 0 && fragments.every((fragment) => {
      const index = rest.indexOf(fragment);
      if (index < 0) return false;
      rest = rest.slice(index + fragment.length);
      return true;
    });
  });
  const isReview = claim.source === "customer_voice";
  const sourceUrl = !isReview && publicSource(evidence?.url);
  const listingUrl = isReview && review && profile?.sources.some(({ mode }) => mode === "live") && publicSource(profile.mapsUrl);
  return (
    <li>
      <strong>{claim.text}</strong>
      <figure>
        <blockquote>“{claim.quote}”</blockquote>
        <figcaption>{isReview ? review?.source ?? "Customer review" : evidence?.title ?? "Research evidence"}{evidence?.provenance.mode === "replay" && " · Replay evidence"}</figcaption>
      </figure>
      {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Open research source</a>}
      {listingUrl && <a href={listingUrl} target="_blank" rel="noreferrer">Open Google Maps listing</a>}
    </li>
  );
}

export function StoryboardPage() {
  const requested = readResearchLocation();
  const id = requested?.id;
  const revision = requested?.revision;
  const [context, setContext] = useState<Context>();
  const [board, setBoard] = useState<Storyboard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;
    const view = api.get(id, revision, signal);
    const savedBoard = view.then(async ({ revision }) =>
      (await api.storyboard(id, revision.number, signal)) ?? api.storyboard(id, undefined, signal),
    );
    Promise.all([api.health(signal), api.profile(signal), view, savedBoard])
      .then(([health, profile, view, saved]) => {
        setContext({ health, profile, view });
        setBoard(saved);
      }, (e: Error) => {
        if (!signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id, revision]);

  const research = id ? { id, revision: context?.view.revision.number ?? revision } : undefined;
  const current = board?.revision === research?.revision ? board : null;
  const images = useStoryboardImages(current);
  const previous = board && !current ? board : null;
  const profile = context?.profile;
  // Opened from "Make this reel" on a saved move (MOVE-02): the reel's first line is the move's hook, so a rewrite keeps `fromMove`.
  const fromMove = readFromMove();
  const move = fromMove ? context?.view.revision.move : undefined;
  const replay = context?.health.mode === "replay";
  const runPending = context?.view.run?.status === "running" || context?.view.run?.status === "queued";
  const seconds = current?.shots.reduce((total, shot) => total + shot.seconds, 0);

  async function generate(input: Record<string, unknown>) {
    if (!research?.revision) return;
    const result = StoryboardInput.safeParse({ revision: research.revision, ...(move ? { fromMove: true } : {}), ...input });
    if (!result.success) {
      setError("Enter a creative idea up to 400 characters and choose a language.");
      return;
    }
    setBusy(true);
    setError("");
    play("whoosh", 0.6);
    try {
      setBoard(await api.createStoryboard(research.id, result.data));
      play("flip");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return generate({ idea: form.get("idea"), language: form.get("language") });
  }

  // The owner already tapped "Make this reel": write it once the research view, the profile and the saved storyboards have loaded.
  const autoWrite = useRef(fromMove);
  useEffect(() => {
    if (!autoWrite.current || !context || !profile || runPending || !research?.revision || busy) return;
    autoWrite.current = false;
    if (!current) void generate({ language: currentWorkspace()?.language === "hi-IN" ? "hi-IN" : "en-IN" });
    // runs once when everything has loaded; `generate` reads that render's state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, profile, runPending, research?.revision, busy]);

  const form = profile && !runPending && (
    <form className="creative-form" onSubmit={write} key={current?.id}>
      <label className="creative-field">
        Creative idea
        <textarea name="idea" rows={4} maxLength={400} defaultValue={current?.idea ?? move?.promote.what.slice(0, 400) ?? context?.view.revision.scope.objective.slice(0, 400) ?? ""} />
      </label>
      <label className="creative-field">
        Voice-over language
        <select name="language" defaultValue={current?.language ?? currentWorkspace()?.language ?? "en-IN"}>
          <option value="en-IN">English</option>
          <option value="hi-IN">Hindi</option>
        </select>
      </label>
      <button className="btn btn-primary" disabled={busy}>
        {busy ? "Writing storyboard…" : current ? "Replace storyboard" : "Write storyboard"}
      </button>
    </form>
  );

  return (
    <WorkflowShell page="storyboard" research={research}>
      <div className="sb-page">
      <div className="creative-intro">
        <div>
          {/* the replay note below already says it is a sample, so the title does not repeat it */}
          <h1>{current?.title.replace(/^Replay sample\s*·\s*/, "") ?? "Storyboard"}</h1>
          {context && <p>{context.view.investigation.title} · Revision {context.view.revision.number}</p>}
        </div>
        {current && <span className="creative-tag num">{current.shots.length} shots · {seconds} s</span>}
      </div>
      {replay && <p className="creative-replay">{context.health.creativeReplay ?
        "Replay sample · Scripted storyboard and replay sources." : "Replay research · The evidence comes from a saved dataset."}</p>}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      {id && !context && !error && <p role="status">Loading your storyboard…</p>}
      {!id && <a className="btn btn-primary" href="/app">Choose an investigation</a>}

      {context && (
        <div className={`creative-layout creative-story-layout${current ? " sb-has-board" : ""}`}>
          <section className="creative-notes creative-brief" aria-labelledby="creative-idea">
            <h2 id="creative-idea">Creative brief</h2>
            {profile && <p>{profile.name}</p>}
            {!profile && (
              <>
                {currentAccountType() && currentAccountType() !== "business" ? (
                  <>
                    <p>Which brand is this storyboard for? Paste its website or Google Maps link and Scout will learn it.</p>
                    <a className="btn btn-primary" href={workflowHref("/app/profile", research)}>Choose the brand</a>
                  </>
                ) : (
                  <>
                    <p>Set up a business profile to write a storyboard.</p>
                    <a className="btn btn-primary" href={workflowHref("/app/profile", research)}>Build business profile</a>
                  </>
                )}
              </>
            )}
            {profile && runPending && (
              <p>Research is still running. <a href={workflowHref("/app", research)}>Return to research</a>.</p>
            )}
            {current && form ? <details className="creative-brief-edit" key={current.id}><summary>Edit creative brief</summary>{form}</details> : form}
            {current && images.status?.available && images.status.ready.length < current.shots.length && <>
              <button className="btn btn-primary" type="button" disabled={images.batch?.busy} onClick={() => void images.generateMissing()}>
                {images.batch?.busy ? "Generating images…" : images.status.ready.length ? "Generate remaining images" : "Generate storyboard images"}
              </button>
              <p role="status">{images.status.ready.length} of {current.shots.length} images ready</p>
              {images.batch?.error && <p className="creative-error" role="alert">{images.batch.error}</p>}
            </>}
            {current && <DownloadStoryboard key={`download:${current.id}`} board={current} ready={images.status?.ready} />}
            {current && <RenderPanel key={`render:${current.id}`} board={current} ready={images.status?.ready} />}
            {previous && <a href={workflowHref("/app/storyboard", { id: previous.investigationId, revision: previous.revision })}>Open saved storyboard for revision {previous.revision}</a>}
          </section>

          <section aria-label="Shot sequence">
            <p className="sr-only" role="status">{busy ? "Writing storyboard" : current ? "Storyboard ready" : ""}</p>
            {current ? (
              <>
                <details className="creative-grounding">
                  <summary>{current.grounding.verified} {current.grounding.verified === 1 ? "claim" : "claims"} verified · {current.grounding.dropped} dropped</summary>
                  {current.shots.some(({ claims }) => claims.length > 0) ? (
                    <ol>
                      {current.shots.filter(({ claims }) => claims.length > 0).map((shot) => (
                        <li key={shot.n}>
                          <a href={`#shot-${shot.n}-sources`} onClick={() => {
                            const details = document.getElementById(`shot-${shot.n}-sources`);
                            if (details instanceof HTMLDetailsElement) details.open = true;
                          }}>Shot {shot.n} · {shot.claims.length} {shot.claims.length === 1 ? "source" : "sources"}</a>
                        </li>
                      ))}
                    </ol>
                  ) : <p>No source-backed claims in this storyboard.</p>}
                </details>
                <StoryboardPlayer key={`player:${current.id}`} board={current} ready={images.status?.ready}
                  onSelect={(n) => document.getElementById(`shot-${n}`)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })} />
                <ol className="creative-shots">
                  {[...current.shots].sort((a, b) => a.n - b.n).map((shot) => (
                    <li key={shot.n} id={`shot-${shot.n}`} className="creative-shot">
                      <header><h2>Shot {shot.n} <span>{BEAT[shot.beat]}</span></h2><span className="num">{shot.seconds} s</span></header>
                      <div className="creative-shot-copy">
                        <div className="creative-frame">
                          <h3>Visual direction</h3>
                          <p>{shot.visual}</p>
                          {shot.onScreenText && <p className="creative-overlay">{shot.onScreenText}</p>}
                        </div>
                        <dl>
                          <dt>Voice-over</dt>
                          <dd>{shot.voiceover}</dd>
                          {shot.onScreenText && <><dt>On-screen text</dt><dd>{shot.onScreenText}</dd></>}
                        </dl>
                      </div>
                      <ShotImage key={`${current.id}:${shot.n}`} board={current} shot={shot}
                        available={images.status?.available ?? false} ready={images.status?.ready.includes(shot.n) ?? false} onReady={images.markReady}
                        batchBusy={images.batch?.busy} />
                      {shot.claims.length > 0 && (
                        <details className="creative-claims" id={`shot-${shot.n}-sources`}>
                          <summary>Claim sources for shot {shot.n}</summary>
                          <ul>{shot.claims.map((claim, i) => (
                            <ClaimSource key={i} claim={claim} view={context.view} profile={profile?.id === current.profileId ? profile : null} />
                          ))}</ul>
                        </details>
                      )}
                    </li>
                  ))}
                </ol>
              </>
            ) : <div className="creative-empty"><h2>Shots appear here</h2><p>The storyboard includes visual direction, voice-over, on-screen copy and sources for verified claims.</p></div>}
          </section>
        </div>
      )}
      </div>
    </WorkflowShell>
  );
}
