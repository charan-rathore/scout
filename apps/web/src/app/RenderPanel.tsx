import { useEffect, useState } from "react";
import { useCue } from "../lib/feel";
import type { Storyboard } from "@scout/contracts";
import { api, apiUrl, type RenderJobView, type RenderState } from "../lib/api";
import { pollRenderJob } from "../lib/render-poll";

export type ReelMedia = { reel: string; poster: string; download: string };

/**
 * The last two steps of the storyboard's path (Approve, Video) as state, so the page can show one action for whichever step is next
 * and play the finished video in the same phone frame as the preview. Approval needs a still for every shot, so the video is exactly
 * what was reviewed.
 */
export function useReelRender(board: Storyboard | null, ready: number[] | undefined) {
  const [state, setState] = useState<RenderState & { board: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [media, setMedia] = useState<{ job: string; urls: ReelMedia }>();
  const [share, setShare] = useState<{ job: string; url: string }>();
  const id = board?.investigationId;
  const draft = board?.id;
  const current = state && state.board === draft ? state : undefined;
  const job = current?.job;
  const active = job?.status === "queued" || job?.status === "running";
  useCue(current?.approvedAt ? "approved" : "draft", { approved: "done" }, draft);
  useCue(job?.status, { done: ["done", "print"], failed: "land" }, job?.id);

  useEffect(() => {
    if (!id || !draft) return;
    const controller = new AbortController();
    api.renderState(id, draft, controller.signal).then((next) => setState({ ...next, board: draft }), () => undefined);
    return () => controller.abort();
  }, [id, draft]);

  useEffect(() => {
    if (!id || !draft || !job || !active) return;
    return pollRenderJob(
      (signal) => api.renderJob(id, draft, job.id, signal),
      (next) => setState((now) => now?.job?.id === next.id ? { ...now, job: next } : now),
    );
  }, [id, draft, job?.id, active]);

  useEffect(() => {
    if (!id || !draft || !job || job.status !== "done") return;
    const controller = new AbortController();
    let revoke: string[] = [];
    (async () => {
      const { links } = await api.renderLinks(id, draft, job.id, controller.signal);
      let urls: ReelMedia;
      if (links) {
        urls = links;
      } else {
        const [reel, poster] = await Promise.all([api.renderFile(id, draft, job.id, "reel.mp4", controller.signal), api.renderFile(id, draft, job.id, "poster.jpg", controller.signal)]);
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
  }, [id, draft, job?.id, job?.status]);

  // WA-01 / SHARE-01: once the video is in, ask for a share link so the share menu's targets are plain links (no pop-up blocker). No link: Download stays the button.
  useEffect(() => {
    if (!id || !draft || !job || job.status !== "done" || media?.job !== job.id || share?.job === job.id) return;
    let cancelled = false;
    api.shareRender(id, draft, job.id).then(({ path }) => !cancelled && setShare({ job: job.id, url: apiUrl(path) }), () => undefined);
    return () => {
      cancelled = true;
    };
  }, [id, draft, job?.id, job?.status, media?.job, share?.job]);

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

  const allReady = !!board && ready !== undefined && board.shots.every((shot) => ready.includes(shot.n));
  const finished = job?.status === "done" && media?.job === job.id ? media.urls : undefined;
  return {
    state: current,
    job,
    active,
    busy,
    error,
    allReady,
    approved: Boolean(current?.approvedAt),
    finished,
    shareUrl: finished && share && share.job === job?.id ? share.url : undefined,
    approve: () => id && draft && void act(async () => setState({ ...(await api.approveStoryboard(id, draft)), board: draft })),
    start: () => id && draft && current && void act(async () => {
      const { job: started } = await api.startRender(id, draft);
      setState({ ...current, job: started });
    }),
  };
}

export type ReelRender = ReturnType<typeof useReelRender>;

export const dollars = (microUsd: number) => `$${(microUsd / 1_000_000).toFixed(2)}`;

export function RenderProgress({ job, slow }: { job: RenderJobView; slow: boolean }) {
  return (
    <div className="sbx-progress" role="status">
      <p>{job.status === "queued" ? "Getting ready…" : `${job.step ?? "Working"}…`} {slow ? "This takes a few minutes. You can leave this page open." : "This takes about a minute."}</p>
      <progress max={100} value={job.progress} aria-label="Video progress" />
    </div>
  );
}
