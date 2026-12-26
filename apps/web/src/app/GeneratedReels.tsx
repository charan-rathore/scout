import { useEffect, useState, type ReactNode } from "react";
import { api, generatedReelFile, type GeneratedReelsPage } from "../lib/api";

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

/** The Reels tab's list: every finished video across the owner's workspaces, newest first. `empty` shows when there are none. */
export default function GeneratedReels({ empty, children }: { empty: ReactNode; children?: ReactNode }) {
  const [page, setPage] = useState<GeneratedReelsPage>();
  const [request, setRequest] = useState<{ before?: string } | undefined>({});
  const [error, setError] = useState("");

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.generatedReels(request.before, signal).then((result) => {
      if (signal.aborted) return;
      setPage((previous) => ({
        before: result.before,
        reels: request.before ? [...(previous?.reels ?? []), ...result.reels] : result.reels,
      }));
      setRequest(undefined);
    }, (reason: Error) => {
      if (signal.aborted) return;
      setError(reason.message);
      setRequest(undefined);
    });
    return () => controller.abort();
  }, [request]);

  const load = () => {
    setError("");
    setRequest({ before: page?.before });
  };

  if (page && page.reels.length === 0 && !page.before) return empty;

  return (
    <section className="saved" id="generated-reels" aria-label="Saved reels" aria-busy={Boolean(request)}>
      {!page && !error && <p role="status">Loading your reels…</p>}
      {page && page.reels.length > 0 && (
        <ul className="saved-grid" aria-label="Finished reels">
          {page.reels.map((reel) => (
            <li key={reel.id}>
              <video aria-label={reel.title} controls playsInline preload="none"
                poster={reel.hasPoster ? generatedReelFile(reel, "poster.jpg") : undefined}
                src={generatedReelFile(reel, "reel.mp4")}
                onPlay={(event) => {
                  const playing = event.currentTarget;
                  document.querySelectorAll<HTMLVideoElement>(".saved video").forEach((video) => {
                    if (video !== playing) video.pause();
                  });
                }} />
              <h2>{reel.title}</h2>
              <p>
                {reel.workspace} · <time dateTime={reel.completedAt}>{dateFormat.format(new Date(reel.completedAt))}</time>
                {reel.durationSeconds !== null && ` · ${Math.round(reel.durationSeconds)} s`}
              </p>
              <div>
                <a className="text-link" href={generatedReelFile(reel, "download.mp4")} download onClick={() => api.memoryDid({ action: "downloaded", what: `the reel “${reel.title}”`.slice(0, 160) })}>Download video</a>
                {reel.replay && <span className="creative-tag">Replay</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="creative-error" role="alert">{error}</p>}
      {(error || page?.before) && (
        <button className="btn btn-quiet" type="button" onClick={load} disabled={Boolean(request)}>
          {request ? "Loading…" : error ? "Try again" : "Load more reels"}
        </button>
      )}
      {children}
    </section>
  );
}
