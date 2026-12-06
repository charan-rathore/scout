import { useEffect, useState } from "react";
import { useCue } from "../lib/feel";
import type { Storyboard } from "@scout/contracts";
import { api, apiUrl, type RenderJobView, type RenderState } from "../lib/api";
import { ShareMenu } from "./ShareMenu";

const POLL_MS = 2000;
type Media = { reel: string; poster: string; download: string };

/** Approve the storyboard, then turn it into a video. Approval needs a still for every shot, so the video is exactly what was reviewed. */
export function RenderPanel({ board, ready }: { board: Storyboard; ready: number[] | undefined }) {
  const [state, setState] = useState<RenderState>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [media, setMedia] = useState<{ job: string; urls: Media }>();
  const [share, setShare] = useState<{ job: string; url: string }>();
  const id = board.investigationId;
  const job = state?.job;
  const active = job?.status === "queued" || job?.status === "running";
  useCue(state?.approvedAt ? "approved" : "draft", { approved: "done" }, board.id);
  useCue(job?.status, { done: ["done", "print"], failed: "land" }, job?.id);

  useEffect(() => {
    const controller = new AbortController();
    api.renderState(id, board.id, controller.signal).then(setState, () => undefined);
    return () => controller.abort();
  }, [id, board.id]);

  useEffect(() => {
    if (!job || !active) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      api.renderJob(id, board.id, job.id, controller.signal).then(({ job: next }) => {
        if (!controller.signal.aborted) setState((current) => current && { ...current, job: next });
      }, () => undefined);
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, [id, board.id, job?.id, active]);

  useEffect(() => {
    if (!job || job.status !== "done" || media?.job === job.id) return;
    let revoke: string[] = [];
    let cancelled = false;
    (async () => {
      const { links } = await api.renderLinks(id, board.id, job.id);
      let urls: Media;
      if (links) {
        urls = links;
      } else {
        const [reel, poster] = await Promise.all([api.renderFile(id, board.id, job.id, "reel.mp4"), api.renderFile(id, board.id, job.id, "poster.jpg")]);
        const made = [URL.createObjectURL(reel), URL.createObjectURL(poster)];
        revoke = made;
        urls = { reel: made[0]!, poster: made[1]!, download: made[0]! };
      }
      if (cancelled) revoke.forEach((url) => URL.revokeObjectURL(url));
      else setMedia({ job: job.id, urls });
    })().catch(() => !cancelled && setError("Scout couldn’t load the finished video. Reload to try again."));
    return () => {
      cancelled = true;
    };
  }, [id, board.id, job?.id, job?.status, media?.job]);

  // WA-01 / SHARE-01: once the video is in, ask for a share link so the share menu's targets are plain links (no pop-up blocker). No link: Download stays the button.
  useEffect(() => {
    if (!job || job.status !== "done" || media?.job !== job.id || share?.job === job.id) return;
    let cancelled = false;
    api.shareRender(id, board.id, job.id).then(({ path }) => !cancelled && setShare({ job: job.id, url: apiUrl(path) }), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, board.id, job?.id, job?.status, media?.job, share?.job]);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;
  const allReady = ready !== undefined && board.shots.every((shot) => ready.includes(shot.n));
  const finished = job?.status === "done" && media?.job === job.id ? media.urls : undefined;
  const shareUrl = finished && share && share.job === job?.id ? share.url : undefined;

  return (
    <section className="render-panel" aria-labelledby="render-title">
      <h2 id="render-title">Video</h2>
      {!state.approvedAt && (
        <>
          <p>{allReady
            ? "Happy with the script and the images? Approve this storyboard to make the video from exactly what you see here."
            : "Generate an image for every shot, then approve the storyboard to make the video."}</p>
          <button className="btn btn-primary" disabled={!allReady || busy}
            onClick={() => void act(async () => setState(await api.approveStoryboard(id, board.id)))}>{busy ? "Approving…" : "Approve storyboard"}</button>
        </>
      )}
      {state.approvedAt && !state.available && <p>Storyboard approved. Video rendering isn’t set up on this server yet.</p>}
      {state.approvedAt && state.available && !job && (
        <>
          <p className="creative-feedback" role="status">Storyboard approved.</p>
          <p>{state.motion
            ? `Each shot will be animated by AI into a short clip, then joined with your voice-over and captions. It takes a few minutes and costs about ${dollars(state.motion.estimateMicroUsd)}.`
            : "The video holds each image while the voice-over plays, with captions. It takes about a minute."}</p>
          <button className="btn btn-primary" disabled={busy}
            onClick={() => void act(async () => { const { job: started } = await api.startRender(id, board.id); setState({ ...state, job: started }); })}>{busy ? "Starting…" : "Generate video"}</button>
        </>
      )}
      {active && <Progress job={job} slow={Boolean(state.motion)} />}
      {job?.status === "failed" && (
        <>
          <p className="creative-error" role="alert">{job.error ?? "The video couldn’t be made."}</p>
          <button className="btn btn-primary" disabled={busy}
            onClick={() => void act(async () => { const { job: started } = await api.startRender(id, board.id); setState({ ...state, job: started }); })}>{busy ? "Starting…" : "Try again"}</button>
        </>
      )}
      {job?.status === "done" && !finished && <p role="status">Loading your video…</p>}
      {finished && (
        <>
          <video className="render-video" controls playsInline preload="metadata" poster={finished.poster} src={finished.reel} />
          {job?.step && job.step !== "Done" && <p role="status">{job.step}</p>}
          {shareUrl ? (
            <>
              <p>Share a link to this video on WhatsApp, X, Telegram and more. The link works for 7 days.</p>
              <div className="creative-actions">
                <ShareMenu url={shareUrl} language={board.language} post={job ? () => api.publishReel({ investigationId: id, jobId: job.id }) : undefined} />
                <a className="text-link" href={finished.download} download="scout-reel.mp4">Download video</a>
                <span className="creative-tag num">{job?.durationSeconds?.toFixed(0)} s · vertical 9:16</span>
              </div>
            </>
          ) : (
            <div className="creative-actions">
              <a className="btn btn-primary" href={finished.download} download="scout-reel.mp4">Download video</a>
              <span className="creative-tag num">{job?.durationSeconds?.toFixed(0)} s · vertical 9:16</span>
            </div>
          )}
        </>
      )}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
    </section>
  );
}

const dollars = (microUsd: number) => `$${(microUsd / 1_000_000).toFixed(2)}`;

function Progress({ job, slow }: { job: RenderJobView; slow: boolean }) {
  return (
    <div role="status">
      <p>{job.status === "queued" ? "Getting ready…" : `${job.step ?? "Working"}…`} {slow ? "This takes a few minutes. You can leave this page open." : "This takes about a minute."}</p>
      <progress max={100} value={job.progress} aria-label="Video progress" />
    </div>
  );
}
