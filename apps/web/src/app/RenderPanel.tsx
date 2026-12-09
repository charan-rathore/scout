import { useEffect, useState } from "react";
import { useCue } from "../lib/feel";
import type { Storyboard } from "@scout/contracts";
import { api, apiUrl, type RenderJobView, type RenderState } from "../lib/api";
import { ShareMenu } from "./ShareMenu";
import { pollRenderJob } from "../lib/render-poll";
import { LockIcon } from "./LockIcon";

type Media = { reel: string; poster: string; download: string };

/**
 * The last two steps of the storyboard's path (Approve, Video), as list items for the steps list beside the shots.
 * Approval needs a still for every shot, so the video is exactly what was reviewed.
 */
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
    return pollRenderJob(
      (signal) => api.renderJob(id, board.id, job.id, signal),
      (next) => setState((current) => current?.job?.id === next.id ? { ...current, job: next } : current),
    );
  }, [id, board.id, job?.id, active]);

  useEffect(() => {
    if (!job || job.status !== "done") return;
    const controller = new AbortController();
    let revoke: string[] = [];
    (async () => {
      const { links } = await api.renderLinks(id, board.id, job.id, controller.signal);
      let urls: Media;
      if (links) {
        urls = links;
      } else {
        const [reel, poster] = await Promise.all([api.renderFile(id, board.id, job.id, "reel.mp4", controller.signal), api.renderFile(id, board.id, job.id, "poster.jpg", controller.signal)]);
        if (controller.signal.aborted) return;
        const made = [URL.createObjectURL(reel), URL.createObjectURL(poster)];
        revoke = made;
        urls = { reel: made[0]!, poster: made[1]!, download: made[0]! };
      }
      if (!controller.signal.aborted) setMedia({ job: job.id, urls });
    })().catch(() => !controller.signal.aborted && setError("Scout couldn’t load the finished video. Reload to try again."));
    return () => {
      controller.abort();
      revoke.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [id, board.id, job?.id, job?.status]);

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

  // Until the saved state arrives both steps wait, so the list does not grow under the reader's eye.
  if (!state) return (
    <>
      <li className="sb-step is-locked"><h3><StepMark state="locked" />Approve</h3><p>Opens when every shot has an image.</p></li>
      <li className="sb-step is-locked"><h3><StepMark state="locked" />Video</h3><p>Opens once you approve.</p></li>
    </>
  );
  const allReady = ready !== undefined && board.shots.every((shot) => ready.includes(shot.n));
  const finished = job?.status === "done" && media?.job === job.id ? media.urls : undefined;
  const shareUrl = finished && share && share.job === job?.id ? share.url : undefined;

  const approved = Boolean(state.approvedAt);
  const startVideo = () => void act(async () => { const { job: started } = await api.startRender(id, board.id); setState({ ...state, job: started }); });
  const videoNow = approved && state.available && (!job || active || job.status === "failed");
  const videoDone = job?.status === "done";

  return (
    <>
      <li className={`sb-step ${approved ? "is-done" : allReady ? "is-now" : "is-locked"}`}>
        <h3><StepMark state={approved ? "done" : allReady ? "now" : "locked"} />Approve</h3>
        {approved ? <p>Approved.</p> : allReady ? (
          <>
            <p>Happy with the script and the images? Approve to make the video from exactly what you see here.</p>
            <button className="btn btn-primary" disabled={busy}
              onClick={() => void act(async () => setState(await api.approveStoryboard(id, board.id)))}>{busy ? "Approving…" : "Approve storyboard"}</button>
          </>
        ) : <p>Opens when every shot has an image.</p>}
      </li>
      <li className={`sb-step ${videoDone ? "is-done" : videoNow ? "is-now" : "is-locked"}`}>
        <h3><StepMark state={videoDone ? "done" : videoNow ? "now" : "locked"} />Video</h3>
        {!approved && <p>Opens once you approve.</p>}
        {approved && !state.available && <p>Video rendering isn’t set up on this server yet.</p>}
        {approved && state.available && !job && (
          <>
            <p>{state.motion
              ? `Each shot will be animated by AI into a short clip, then joined with your voice-over and captions. It takes a few minutes and costs about ${dollars(state.motion.estimateMicroUsd)}.`
              : "The video holds each image while the voice-over plays, with captions. It takes about a minute."}</p>
            <button className="btn btn-primary" disabled={busy} onClick={startVideo}>{busy ? "Starting…" : "Generate video"}</button>
          </>
        )}
        {active && <Progress job={job} slow={Boolean(state.motion)} />}
        {job?.status === "failed" && (
          <>
            <p className="creative-error" role="alert">{job.error ?? "The video couldn’t be made."}</p>
            <button className="btn btn-primary" disabled={busy} onClick={startVideo}>{busy ? "Starting…" : "Try again"}</button>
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
      </li>
    </>
  );
}

/** Where a step stands: a tick when done, a padlock while it waits, a filled dot when it is the one to do now. The words say it too. */
export function StepMark({ state }: { state: "done" | "now" | "locked" }) {
  return (
    <span className="sb-mark" aria-hidden="true">{state === "done" ? "✓" : state === "locked" ? <LockIcon /> : <i />}</span>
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
