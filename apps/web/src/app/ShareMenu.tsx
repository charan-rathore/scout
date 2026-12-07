import { useRef, useState } from "react";
import type { FeedPost } from "@scout/contracts";
import { feedHref } from "../lib/feed";
import { canNativeShare, copyLink, nativeShareData, shareTargets } from "../lib/share";

type Posted = { kind: "idle" } | { kind: "busy" } | { kind: "done"; href: string } | { kind: "failed"; message: string };

/**
 * SHARE-01: one button opens a menu of places to share a finished reel: WhatsApp, X, Telegram, Facebook, LinkedIn, email, the link
 * itself, and (on a phone) every other app through the system share sheet. Each is a plain link the owner taps send in. Scout posts
 * nothing itself. A native <dialog> gives the focus trap, Esc to close and the backdrop for free. With `post`, the first row puts the
 * reel on Scout's own feed (FEED-03); that is the one place Scout posts anything, and only when the owner taps it.
 */
export function ShareMenu({ url, language, post }: { url: string; language: "hi-IN" | "en-IN"; post?: () => Promise<FeedPost> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [posted, setPosted] = useState<Posted>({ kind: "idle" });
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        aria-haspopup="dialog"
        onClick={() => {
          setCopied("idle");
          dialog.current?.showModal();
        }}
      >
        Share this reel
      </button>
      {/* a tap on the dim area (the dialog element itself, outside its content) closes it */}
      <dialog ref={dialog} className="share-dialog" aria-labelledby="share-title" onClick={(e) => e.target === e.currentTarget && close()}>
        <div className="share-body">
          <h3 id="share-title">Share this reel</h3>
          <p>
            Pick where it goes. Other apps open and you tap send.
            {post ? " Scout posts to its own feed only if you pick that row." : " Scout posts nothing for you."} The link works for 7 days.
          </p>
          <ul className="share-list">
            {post && (
              <li>
                {posted.kind === "done" ? (
                  <a className="share-row" href={posted.href}>
                    On the Scout feed
                    <span className="share-note" role="status">Posted. See it</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    className="share-row"
                    disabled={posted.kind === "busy"}
                    onClick={() => {
                      setPosted({ kind: "busy" });
                      post().then(
                        (p) => setPosted({ kind: "done", href: feedHref({ handle: p.business.handle, post: p.id }) }),
                        (e: unknown) => setPosted({ kind: "failed", message: e instanceof Error ? e.message : "Couldn’t post it. Try again." }),
                      );
                    }}
                  >
                    Post on Scout feed
                    <span className="share-note" role="status">{posted.kind === "busy" ? "Posting…" : ""}</span>
                  </button>
                )}
                {posted.kind === "failed" && <p className="creative-error" role="alert">{posted.message}</p>}
              </li>
            )}
            {canNativeShare() && (
              <li>
                <button
                  type="button"
                  className="share-row"
                  onClick={() => {
                    // a closed sheet rejects with AbortError: nothing to report
                    void navigator.share(nativeShareData(url, language)).then(close, () => undefined);
                  }}
                >
                  More apps
                </button>
              </li>
            )}
            {shareTargets(url, language).map((t) => (
              <li key={t.id}>
                <a
                  className="share-row"
                  href={t.href}
                  {...(t.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  onClick={() => setTimeout(close, 0)}
                >
                  {t.label}
                </a>
              </li>
            ))}
            <li>
              <button type="button" className="share-row" onClick={() => void copyLink(url).then((ok) => setCopied(ok ? "done" : "failed"))}>
                Copy link
                <span className="share-note" role="status">
                  {copied === "done" ? "Copied" : copied === "failed" ? "Couldn’t copy. Press and hold the link instead." : ""}
                </span>
              </button>
            </li>
          </ul>
          {copied === "failed" && (
            <p className="share-fallback">
              <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>
            </p>
          )}
          <button type="button" className="text-link share-close" onClick={close}>Close</button>
        </div>
      </dialog>
    </>
  );
}
