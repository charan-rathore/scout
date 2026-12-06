import { useRef, useState } from "react";
import { canNativeShare, copyLink, nativeShareData, shareTargets } from "../lib/share";

/**
 * SHARE-01: one button opens a menu of places to share a finished reel: WhatsApp, X, Telegram, Facebook, LinkedIn, email, the link
 * itself, and (on a phone) every other app through the system share sheet. Each is a plain link the owner taps send in. Scout posts
 * nothing itself. A native <dialog> gives the focus trap, Esc to close and the backdrop for free.
 */
export function ShareMenu({ url, language }: { url: string; language: "hi-IN" | "en-IN" }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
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
          <p>Pick where it goes. The app opens and you tap send; Scout posts nothing for you. The link works for 7 days.</p>
          <ul className="share-list">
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
