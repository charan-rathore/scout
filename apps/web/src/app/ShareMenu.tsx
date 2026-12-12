import { useRef, useState } from "react";
import type { FeedPost } from "@scout/contracts";
import { Bird } from "../landing/Bird";
import { ShareIcon } from "./ShareIcon";
import { feedHref } from "../lib/feed";
import { api, ScoutApiError } from "../lib/api";
import { canNativeShare, copyLink, nativeShareData, shareTargets } from "../lib/share";

type Posted = { kind: "idle" } | { kind: "busy" } | { kind: "done"; href: string } | { kind: "failed"; message: string };

/**
 * SHARE-01: one button opens a menu of places to share a finished reel: WhatsApp, X, Telegram, Facebook, LinkedIn, email, the link
 * itself, and (on a phone) every other app through the system share sheet. WhatsApp leads as the one filled action; the rest are quiet
 * rows. Each is a plain link the owner taps send in. Scout posts nothing itself. A native <dialog> gives the focus trap, Esc to close and the backdrop for free. With `post`, the first row puts the
 * reel on Scout's own feed (FEED-03); that is the one place Scout posts anything, and only when the owner taps it.
 */
type Insta = { kind: "idle" } | { kind: "busy" } | { kind: "done"; mediaId?: string } | { kind: "connect"; link?: string } | { kind: "failed"; message: string };

export function ShareMenu({ url, language, post, instagram }: { url: string; language: "hi-IN" | "en-IN"; post?: () => Promise<FeedPost>; instagram?: () => Promise<{ mediaId?: string }> }) {
  const [insta, setInsta] = useState<Insta>({ kind: "idle" });
  const postInsta = () => {
    if (!instagram) return;
    setInsta({ kind: "busy" });
    instagram().then(
      (r) => setInsta({ kind: "done", ...(r.mediaId ? { mediaId: r.mediaId } : {}) }),
      (e) => {
        const err = e as ScoutApiError;
        const link = (err.details as { connectLink?: string } | undefined)?.connectLink;
        setInsta(err.status === 409 ? { kind: "connect", ...(link ? { link } : {}) } : { kind: "failed", message: err.message });
      },
    );
  };
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const [posted, setPosted] = useState<Posted>({ kind: "idle" });
  const close = () => dialog.current?.close();
  const targets = shareTargets(url, language);
  const whatsapp = targets.find((t) => t.id === "whatsapp");
  const others = targets.filter((t) => t.id !== "whatsapp");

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
            Other apps open and you tap send.
            {post ? " Scout posts only if you pick its feed." : " Scout posts nothing for you."} The link works for 7 days.
          </p>
          {/* WhatsApp is where a shop owner sends a reel first, so it is the one filled action; the rest are quiet rows */}
          {whatsapp && (
            <a className="btn btn-primary share-primary" href={whatsapp.href} target="_blank" rel="noopener noreferrer" onClick={() => { api.memoryDid({ action: "shared", what: "a reel on WhatsApp" }); setTimeout(close, 0); }}>
              <ShareIcon name="whatsapp" />
              Send on WhatsApp
            </a>
          )}
          {instagram && (
            <div className="share-insta" aria-live="polite">
              {insta.kind === "idle" && <button type="button" className="btn btn-quiet share-primary" onClick={postInsta}><ShareIcon name="instagram" />Post on my Instagram</button>}
              {insta.kind === "busy" && <p>Posting… Instagram takes about a minute to process a reel.</p>}
              {insta.kind === "done" && <p>Posted on your Instagram. Scout will read how it did and use it for next week's move.</p>}
              {insta.kind === "connect" && (
                <p>
                  Connect your shop's Instagram once (a Business or Creator account).{" "}
                  {insta.link ? <a href={insta.link} target="_blank" rel="noopener noreferrer">Connect Instagram</a> : "Ask Scout's team to switch it on."} Then tap Post again.
                  {" "}<button type="button" className="share-row" onClick={postInsta}>Post again</button>
                </p>
              )}
              {insta.kind === "failed" && <p role="alert">{insta.message}</p>}
            </div>
          )}
          <ul className="share-list">
            {canNativeShare() && (
              <li>
                <button
                  type="button"
                  className="share-row"
                  onClick={() => {
                    // a closed sheet rejects with AbortError: nothing to report
                    void navigator.share(nativeShareData(url, language)).then(() => { api.memoryDid({ action: "shared", what: "a reel" }); close(); }, () => undefined);
                  }}
                >
                  <ShareIcon name="apps" />
                  More apps
                </button>
              </li>
            )}
            {others.map((t) => (
              <li key={t.id}>
                <a
                  className="share-row"
                  href={t.href}
                  {...(t.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  onClick={() => { api.memoryDid({ action: "shared", what: `a reel: ${t.label}` }); setTimeout(close, 0); }}
                >
                  <ShareIcon name={t.id} />
                  {t.label}
                </a>
              </li>
            ))}
            <li>
              <button type="button" className="share-row" onClick={() => void copyLink(url).then((ok) => { setCopied(ok ? "done" : "failed"); if (ok) api.memoryDid({ action: "copied_link", what: "a reel" }); })}>
                <ShareIcon name="link" />
                Copy link
                <span className="share-note" role="status">{copied === "done" ? "Copied" : copied === "failed" ? "Not copied" : ""}</span>
              </button>
            </li>
          </ul>
          {copied === "failed" && (
            <p className="share-fallback">
              Press and hold the link to copy it: <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>
            </p>
          )}
          {post && (
            <div className="share-scout">
              <h4>On Scout</h4>
              {posted.kind === "done" ? (
                <p className="share-posted" role="status">Posted on the Scout feed. <a className="text-link" href={posted.href}>See it</a></p>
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
                  <Bird size={20} />
                  Post on Scout feed
                  <span className="share-note" role="status">{posted.kind === "busy" ? "Posting…" : "Public"}</span>
                </button>
              )}
              {posted.kind === "failed" && <p className="creative-error" role="alert">{posted.message}</p>}
            </div>
          )}
          <button type="button" className="text-link share-close" onClick={close}>Close</button>
        </div>
      </dialog>
    </>
  );
}
