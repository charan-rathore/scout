import { useEffect, useRef, useState } from "react";
import { api, generatedReelFile, type GeneratedReelsPage } from "../lib/api";

const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

export default function GeneratedReels() {
  const section = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(() => location.hash === "#generated-reels");
  const [page, setPage] = useState<GeneratedReelsPage>();
  const [request, setRequest] = useState<{ before?: string }>();
  const [error, setError] = useState("");

  useEffect(() => {
    const openFromLink = () => {
      if (location.hash !== "#generated-reels") return;
      setOpen(true);
      section.current?.scrollIntoView({ block: "start" });
    };
    openFromLink();
    window.addEventListener("hashchange", openFromLink);
    return () => window.removeEventListener("hashchange", openFromLink);
  }, []);

  useEffect(() => {
    if (!open || page || error) return;
    setRequest((current) => current ?? {});
  }, [open, page, error]);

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

  const handleLoad = () => {
    setError("");
    setRequest({ before: page?.before });
  };

  return (
    <details className="bp-reels" id="generated-reels" ref={section} open={open}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
        if (!event.currentTarget.open) event.currentTarget.querySelectorAll("video").forEach((video) => video.pause());
      }}>
      <summary><span>Generated reels</span></summary>
      <div className="bp-reels-content" aria-busy={Boolean(request)}>
        {!page && !error && <p role="status">Loading your reels…</p>}
        {page?.reels.length === 0 && <p>Your finished reels will appear here.</p>}
        {page && page.reels.length > 0 && (
          <ul className="bp-reels-grid" aria-label="Finished reels">
            {page.reels.map((reel) => (
              <li key={reel.id}>
                <video aria-label={reel.title} controls playsInline preload="none"
                  poster={reel.hasPoster ? generatedReelFile(reel, "poster.jpg") : undefined}
                  src={generatedReelFile(reel, "reel.mp4")}
                  onPlay={(event) => {
                    const playing = event.currentTarget;
                    section.current?.querySelectorAll("video").forEach((video) => {
                      if (video !== playing) video.pause();
                    });
                  }} />
                <div className="bp-reel-detail">
                  <h3>{reel.title}</h3>
                  <p>
                    {reel.workspace} · <time dateTime={reel.completedAt}>{dateFormat.format(new Date(reel.completedAt))}</time>
                    {reel.durationSeconds !== null && ` · ${Math.round(reel.durationSeconds)} s`}
                  </p>
                  <div className="bp-reel-actions">
                    <a className="text-link" href={generatedReelFile(reel, "download.mp4")} download onClick={() => api.memoryDid({ action: "downloaded", what: `the reel “${reel.title}”`.slice(0, 160) })}>Download video</a>
                    {reel.replay && <span className="creative-tag">Replay</span>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="creative-error" role="alert">{error}</p>}
        {(error || page?.before) && (
          <button className="btn btn-quiet" type="button" onClick={handleLoad} disabled={Boolean(request)}>
            {request ? "Loading…" : error ? "Try again" : "Load more reels"}
          </button>
        )}
      </div>
    </details>
  );
}
