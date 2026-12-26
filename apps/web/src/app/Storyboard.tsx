import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { play } from "../lib/sound";
import { StoryboardInput, type BusinessProfile, type InvestigationView, type Storyboard } from "@scout/contracts";
import { api, type Health } from "../lib/api";
import { currentAccountType, currentWorkspace } from "../lib/accounts";
import { askForCall } from "../lib/call-intent";
import { readResearchLocation, reelAskedFor, reelRequestTaken, TALK_HREF, workflowHref } from "../lib/workflow";
import { readFromMove } from "../lib/move-reel";
import { requestLanguage } from "@scout/creative/language";
import { WorkflowShell } from "./WorkflowShell";
import { inDemo } from "./AccountGate";
import { ShareMenu } from "./ShareMenu";
import { DownloadStoryboard, useStills, useStoryboardImages } from "./StoryboardImages";
import { RenderProgress, useReelRender } from "./RenderPanel";
import { ReelStage } from "./StoryboardPlayer";
import { claimSource, ShotList, shotTimes } from "./ShotList";
import GeneratedReels from "./GeneratedReels";
import { SnakeGame } from "./SnakeGame";
import "../styles/storyboard.css";
import "../styles/reel.css";

type Context = { health: Health; profile: BusinessProfile | null; view: InvestigationView };

/** The Instagram caption: the reel's title and idea, as the owner approved them. */
const reelCaption = (b: { title: string; idea: string }) => [b.title, b.idea].filter(Boolean).join("\n\n").slice(0, 2200);

/**
 * The Reels tab with no reel to show. "No reel yet" is said only when the owner's saved list was read and is empty;
 * signed out or in the demo there is no list to read.
 */
function NoReel({ known, latest }: { known?: boolean; latest?: string }) {
  return (
    <section className="reels-empty">
      <div aria-hidden="true"><i /><i /><i /></div>
      <h2>{known ? "No reel yet" : "Pick up a reel or start one"}</h2>
      <p>Tell Scout what you want to sell. It writes the shots from what it finds.</p>
      <a className="btn btn-primary" href={TALK_HREF} onClick={askForCall}>Talk to Scout</a>
      {latest && <a className="text-link" href={workflowHref("/app", { id: latest })}>Latest research</a>}
    </section>
  );
}

/** The Reels tab's list of finished videos, shown when no research is picked or the list is asked for by name. */
function SavedReels() {
  const owner = !inDemo() && !!currentWorkspace();
  const [latest, setLatest] = useState<string>();
  useEffect(() => {
    if (!owner) return;
    // if the list can't be read, the link is left out
    api.list().then(({ investigations }) => setLatest(investigations[0]?.id), () => undefined);
  }, [owner]);
  if (!owner) return <NoReel />;
  return (
    <GeneratedReels empty={<NoReel known latest={latest} />}>
      {latest && <a className="text-link" href={workflowHref("/app", { id: latest })}>Latest research</a>}
    </GeneratedReels>
  );
}

const SAVED_HREF = "/app/storyboard#generated-reels";

export function StoryboardPage() {
  const listed = location.hash === "#generated-reels";
  const requested = listed ? undefined : readResearchLocation();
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
  const stills = useStills(current, images.status?.ready);
  const render = useReelRender(current, images.status?.ready);
  const previous = board && !current ? board : null;
  const profile = context?.profile;
  // Opened from "Make this reel" on a saved move (MOVE-02): the reel's first line is the move's hook, so a rewrite keeps `fromMove`.
  const fromMove = readFromMove();
  const move = fromMove ? context?.view.revision.move : undefined;
  const replay = context?.health.mode === "replay";
  const runPending = context?.view.run?.status === "running" || context?.view.run?.status === "queued";
  // The reel speaks the language the owner asked for this research in; the account's language only when that isn't known.
  const askedIn = (context && requestLanguage(context.view)) ?? (currentWorkspace()?.language === "hi-IN" ? "hi-IN" : "en-IN");
  useEffect(() => {
    if (!runPending || !id) return;
    const controller = new AbortController();
    const poll = setInterval(() => {
      void api.get(id, revision, controller.signal).then((view) => {
        if (!controller.signal.aborted) setContext((previous) => previous && { ...previous, view });
      }, () => undefined);
    }, 1200);
    return () => {
      clearInterval(poll);
      controller.abort();
    };
  }, [id, revision, runPending]);

  const seconds = current?.shots.reduce((total, shot) => total + shot.seconds, 0);

  // A script written on this visit gets its pictures made straight away; an old one waits to be asked.
  const toPaint = useRef<string>(undefined);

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
      const written = await api.createStoryboard(research.id, result.data);
      toPaint.current = written.id;
      setBoard(written);
      play("flip");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openWith(option: number) {
    if (!current) return;
    setBusy(true);
    setError("");
    try {
      const changed = await api.chooseHook(current.investigationId, current.id, option);
      setBoard(changed);
      play("flip");
      // The first shot's picture was drawn for the old opening, so it is made again.
      const first = changed.shots[0]!.n;
      if (images.status?.ready.includes(first)) void images.redraw(first);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function write(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    return generate({ idea: String(form.get("idea") ?? "").trim() || undefined, language: form.get("language") });
  }

  // The owner already asked for this reel, by voice or by tapping "Make this reel": write it once the research view,
  // the profile and the saved storyboards have loaded.
  const autoWrite = useRef(fromMove || reelAskedFor(id));
  useEffect(() => {
    if (!autoWrite.current || !context || !profile || runPending || !research?.revision || busy) return;
    autoWrite.current = false;
    reelRequestTaken();
    if (current) return;
    // no `idea` here: the writer reads what the owner asked from the research question, in the language they asked in
    void generate({ language: askedIn });
    // runs once when everything has loaded; `generate` reads that render's state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, profile, runPending, research?.revision, busy]);
  const writing = busy || (autoWrite.current && !!profile && !runPending && !error);

  useEffect(() => {
    if (!current || toPaint.current !== current.id || !images.status) return;
    toPaint.current = undefined;
    if (images.status.available && images.missing.length) void images.generateMissing();
    // once per newly written script, as soon as its picture status is known
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, images.status]);

  const languageName = (language: string) => language === "hi-IN" ? "Hindi" : "English";
  const form = (rewrite: boolean) => profile && !runPending && (
    <form className="sbx-form" onSubmit={write} key={`${current?.id ?? "new"}-${askedIn}`}>
      <label className="creative-field">
        What should the reel say?
        <textarea name="idea" rows={4} maxLength={400} disabled={busy} placeholder="Leave it empty and Scout comes up with the idea" defaultValue={current?.idea ?? move?.promote.what.slice(0, 400) ?? ""} />
      </label>
      <label className="creative-field">
        Voice-over language
        <select name="language" disabled={busy} defaultValue={current?.language ?? askedIn}>
          <option value="en-IN">English</option>
          <option value="hi-IN">Hindi</option>
        </select>
      </label>
      <button className={rewrite ? "btn btn-quiet" : "btn btn-primary"} disabled={busy}>
        {busy ? "Writing the script…" : rewrite ? "Rewrite the script" : "Write the script"}
      </button>
    </form>
  );

  const job = render.job;
  const rendering = !!job && render.active;
  const made = job?.status === "done";

  /** What is left before the video, and the one button that does it. */
  function nextStep(total: number): { title?: string; note?: ReactNode; done?: number; action?: ReactNode } {
    const painted = total - images.missing.length;
    if (!images.status) return { title: "Checking your pictures…" };
    if (images.batch?.busy) return { title: `Making picture ${Math.min(painted + 1, total)} of ${total}…`, done: painted / total };
    if (images.missing.length && !images.status.available) return {
      title: "Pictures aren’t set up here",
      note: "This server can’t make pictures yet, so the video stays closed. Download the storyboard to shoot it yourself.",
    };
    if (images.missing.length) return {
      title: painted ? `${painted} of ${total} pictures made` : undefined,
      note: painted ? undefined : "One for every shot, made to look like your business.",
      action: (
        <button className="btn btn-primary" type="button" onClick={() => void images.generateMissing()}>
          {painted ? `Make the other ${images.missing.length}` : "Make the pictures"}
        </button>
      ),
    };
    if (!render.state) return { title: "Checking the video…" };
    if (!render.state.available) return { title: "Your pictures are ready", note: "Video rendering isn’t set up on this server yet." };
    return {
      title: "Happy with these?",
      note: render.state.motion
        ? "Scout animates each picture and adds the voice-over and captions. A few minutes."
        : "Scout adds the voice-over and captions. About a minute.",
      action: create("Create reel"),
    };
  }
  const create = (label: string) => (
    <button className="btn btn-primary" type="button" disabled={render.busy || busy} onClick={render.create}>{render.busy ? "Starting…" : label}</button>
  );
  const failed = job?.status === "failed";
  const next = current && !rendering && !made && !failed ? nextStep(current.shots.length) : undefined;
  // The button is under the shots; the game that replaces them is at the top.
  useEffect(() => {
    if (rendering) scrollTo({ top: 0, behavior: "smooth" });
  }, [rendering]);
  const nextError = render.error || images.batch?.error;

  // Another opening is offered until the video is approved; it needs the first picture redrawn, so this server must be able to make one.
  const canSwap = !!images.status && (images.status.available || images.status.ready.length === 0)
    && !images.batch?.busy && !!render.state && !render.state.approvedAt && !render.busy;
  const openings = current && canSwap ? current.hookOptions ?? [] : [];
  const ideas = current && profile && !runPending && !rendering && !images.batch?.busy ? current.otherIdeas ?? [] : [];

  const accountType = currentAccountType();
  const empty: ReactNode = !profile ? (
    <div className="sbx-ask">
      <h2>{accountType && accountType !== "business" ? "Which brand is this reel for?" : "First, tell Scout about your business"}</h2>
      <p>{accountType && accountType !== "business"
        ? "Paste its website or Google Maps link and Scout will learn it."
        : "Scout writes the reel in your shop’s own voice, from your reviews and what you sell."}</p>
      <a className="btn btn-primary" href={workflowHref("/app/profile", research)}>{accountType && accountType !== "business" ? "Choose the brand" : "Build business profile"}</a>
    </div>
  ) : runPending ? (
    <div className="sbx-ask">
      <h2>Research is still running</h2>
      <p>Scout writes the script from what the research finds. <a className="text-link" href={workflowHref("/app", research)}>Return to research</a></p>
    </div>
  ) : (
    <div className="sbx-ask">
      <h2>Creative brief</h2>
      <p>Shape the script for {profile.name} before Scout writes the shots.</p>
      {form(false)}
    </div>
  );

  const title = current?.title.replace(/^Replay sample\s*·\s*/, "");
  const tag = replay ? (context?.health.creativeReplay ? "Replay sample" : "Replay research") : undefined;
  const ownProfile = current && profile?.id === current.profileId ? profile ?? null : null;
  const stage = !current ? undefined : rendering ? "rendering" : made ? "done" : failed ? "failed" : "shots";
  const heading = !id ? "Your reels" : writing && !current ? "Writing your reel…" : stage === "done" ? "Ready to post" : "Your reel";
  const owner = !inDemo() && !!currentWorkspace();
  const shots = current && <ShotList board={current} stills={stills} images={images} view={context!.view} profile={ownProfile} />;
  // the line the finished reel is remembered by: its proof, else its opening
  const best = current?.shots.find(({ beat }) => beat === "proof") ?? current?.shots[0];

  const about = current && context && (
    <div className="reel-about">
      <p className="reel-chip">{current.shots.length} shots · {seconds} s · {languageName(current.language)}</p>
      <p className="sbx-meta">
        {title} · from <a href={workflowHref("/app", research)}>{context.view.investigation.title}</a> · revision {context.view.revision.number}
      </p>
      {stage !== "failed" && <DownloadStoryboard key={`download:${current.id}`} board={current} ready={images.status?.ready} />}
    </div>
  );

  const alternatives = current && openings.length + ideas.length > 0 && (
    <section className="sbx-alts" aria-label="Other ways to tell it">
      {openings.length > 0 && (
        <div>
          <h2>Open it another way</h2>
          <ul>
            {openings.map((hook, i) => (
              <li key={hook.voiceover}>
                <button type="button" disabled={busy} onClick={() => void openWith(i)}>
                  <span lang={current.language}>“{hook.voiceover}”</span>
                  <small>{hook.lever}</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {ideas.length > 0 && (
        <div>
          <h2>Or tell a different story</h2>
          <ul>
            {ideas.map((idea) => (
              <li key={idea}>
                <button type="button" disabled={busy} onClick={() => void generate({ idea, language: current.language })}>
                  <span>{idea}</span>
                  <small>Writes a new script</small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );

  return (
    <WorkflowShell page="storyboard" research={research}>
      <div className="sbx">
        <header className="sbx-head">
          <h1>{heading}</h1>
          {tag && <p className="reel-replay">{tag}</p>}
          {replay && <p className="sr-only">{context?.health.creativeReplay ? "Replay sample: a scripted storyboard and replay sources." : "Replay research: the evidence comes from a saved dataset."}</p>}
          {id && owner && <a className="text-link" href={SAVED_HREF}>All reels</a>}
        </header>

        {!!error && <p className="creative-error" role="alert">{error}</p>}
        {id && !context && !error && <p className="sbx-loading" role="status">Loading your storyboard…</p>}
        {!id && <SavedReels />}
        {previous && <p className="sbx-meta"><a href={workflowHref("/app/storyboard", { id: previous.investigationId, revision: previous.revision })}>Open the storyboard saved for revision {previous.revision}</a></p>}

        {context && (
          <>
            <p className="sr-only" role="status">{writing ? "Writing storyboard" : current ? "Storyboard ready" : ""}</p>
            {!current && (writing ? (
              <div className="reel-writing" aria-busy="true">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="m10 9 5 3-5 3z" /></svg>
                <p>Reading what Scout found.</p>
                <ShotList />
              </div>
            ) : (
              <section className="sbx-setup" aria-label="Prepare the storyboard">
                {empty}
                <aside className="sbx-research" aria-label="Research behind this reel">
                  <h2>From your research</h2>
                  <p><a href={workflowHref("/app", research)}>{context.view.investigation.title} <span aria-hidden="true">↗</span></a></p>
                  <p className="sbx-meta">Revision {context.view.revision.number} · {context.view.evidence.length} sources
                    {tag && <> · {tag}</>}
                  </p>
                  {context.view.insights.length > 0 && (
                    <ul>{context.view.insights.slice(0, 2).map(({ text }) => <li key={text}>{text}</li>)}</ul>
                  )}
                </aside>
              </section>
            ))}

            {current && (
              <div className={`reel-cols is-${stage}`}>
                <div className="reel-main">
                  {stage === "shots" && shots}

                  {stage === "rendering" && job && (
                    <section className="reel-making" aria-label="Making your reel">
                      <div className="reel-game"><SnakeGame /></div>
                      <h2>Putting your reel together</h2>
                      <RenderProgress job={job} slow={Boolean(render.state?.motion)} />
                    </section>
                  )}

                  {stage === "done" && (
                    render.finished
                      ? <video className="reel-video" controls playsInline preload="metadata" poster={render.finished.poster} src={render.finished.reel} aria-label="Your finished reel" />
                      : <p className="reel-video" role="status">Loading your video…</p>
                  )}

                  {stage === "failed" && (
                    <section className="reel-failed" aria-labelledby="reel-failed-title">
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.5 20h19zM12 10v5M12 17.5v.1" /></svg>
                      <h2 id="reel-failed-title">The video did not finish</h2>
                      <p>Your script and pictures are saved. Nothing was posted.</p>
                      <p className="creative-error" role="alert">{job?.error ?? "The video couldn’t be made."}</p>
                      {nextError && <p className="creative-error" role="alert">{nextError}</p>}
                      {create("Try again")}
                      <DownloadStoryboard key={`failed:${current.id}`} board={current} ready={images.status?.ready} label="Download the script" />
                    </section>
                  )}
                </div>

                <div className="reel-side">
                  {stage === "done" ? (
                    <>
                      <p className="reel-quote" lang={current.language}>“{best?.voiceover}”</p>
                      <p className="reel-facts">
                        {job?.durationSeconds ? `${job.durationSeconds.toFixed(0)} s · ` : ""}voice and captions{tag && ` · ${tag}`}
                      </p>
                      {render.finished && (render.shareUrl ? (
                        <>
                          <ShareMenu url={render.shareUrl} language={current.language} post={() => api.publishReel({ investigationId: current.investigationId, jobId: job!.id })} instagram={() => api.postInstagramReel(render.shareUrl!, reelCaption(current))} />
                          <a className="text-link" href={render.finished.download} download="scout-reel.mp4" onClick={() => api.memoryDid({ action: "downloaded", what: `the reel “${current.title}”`.slice(0, 160) })}>Download video</a>
                          <p className="sbx-meta">The share link works for 7 days.</p>
                        </>
                      ) : <a className="btn btn-primary" href={render.finished.download} download="scout-reel.mp4" onClick={() => api.memoryDid({ action: "downloaded", what: "the reel video" })}>Download video</a>)}
                      {nextError && <p className="creative-error" role="alert">{nextError}</p>}
                      {current.shots.some(({ claims }) => claims.length > 0) && (
                        <section className="reel-lines" aria-labelledby="reel-lines-title">
                          <h2 id="reel-lines-title">Where the lines came from</h2>
                          <ul>
                            {shotTimes(current).filter(({ shot }) => shot.claims.length > 0).map(({ shot, time }) => (
                              <li key={shot.n}>
                                <span>{time}</span>
                                {shot.claims.map((claim, i) => {
                                  const source = claimSource(claim, context.view, ownProfile);
                                  const href = source.url || source.listing;
                                  const name = `${source.name}${source.replay ? " · replay" : ""}`;
                                  return href ? <a key={i} href={href} target="_blank" rel="noreferrer">{name}</a> : <b key={i}>{name}</b>;
                                })}
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      <a className="text-link" href="/app">Make another reel</a>
                      {about}
                    </>
                  ) : (
                    <>
                      {stage !== "rendering" && about}
                      {stage === "shots" && alternatives}
                      {next && (
                        <div className="reel-next" aria-live="polite">
                          {next.title && <h2>{next.title}</h2>}
                          {next.note && <p>{next.note}</p>}
                          {next.done !== undefined && <progress max={1} value={next.done} aria-label="Pictures made" />}
                          {nextError && <p className="creative-error" role="alert">{nextError}</p>}
                          {next.action}
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="reel-folds">
                  {stage !== "shots" && stage !== "rendering" && alternatives}
                  {stage !== "shots" && (
                    <details key={`shots:${current.id}`}>
                      <summary>Shots and sources</summary>
                      {shots}
                    </details>
                  )}
                  <details key={`preview:${current.id}`}>
                    <summary>Preview and checks</summary>
                    <ReelStage
                      board={current}
                      label={`scout · reel · ${profile?.name ?? context.view.investigation.title}`}
                      tag={tag}
                      stills={stills}
                      painting={images.batch?.busy ? images.batch.painting : undefined}
                    />
                  </details>
                  {profile && !runPending && (
                    <details className="sbx-brief" key={current.id}>
                      <summary>
                        <span className="sbx-brief-k">Creative brief</span>
                        <span className="sbx-brief-v">{current.idea ? `“${current.idea}”` : profile.name} · {languageName(current.language)}</span>
                        <span className="text-link" aria-hidden="true">Edit</span>
                      </summary>
                      {form(true)}
                    </details>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </WorkflowShell>
  );
}
