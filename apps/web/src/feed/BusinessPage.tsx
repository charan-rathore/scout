import { useEffect, useState, type FormEvent } from "react";
import type { BusinessPage } from "@scout/contracts";
import { api, apiUrl, ScoutApiError } from "../lib/api";
import { feedHref, readHandle, seconds } from "../lib/feed";
import { logoDataUrl } from "../lib/logo";
import { Avatar } from "./Avatar";
import { Bird } from "../landing/Bird";
import { ownerOfPage } from "./owner";
import "../styles/feed.css";

type Load = { kind: "loading" } | { kind: "missing" } | { kind: "error"; message: string } | { kind: "ready"; page: BusinessPage };

/**
 * A business's public page (FEED-03): its logo and name (the handle is its ID on Scout) and the reels it posted. The owner, signed in,
 * also sees a way to change the bio and logo and to take a reel down; everyone else only reads.
 */
export function BusinessScreen() {
  const handle = readHandle();
  const [load, setLoad] = useState<Load>(handle ? { kind: "loading" } : { kind: "missing" });
  const [own, setOwn] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!handle) return;
    const controller = new AbortController();
    api.business(handle, controller.signal).then(
      (page) => setLoad({ kind: "ready", page }),
      (e: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(e instanceof ScoutApiError && e.status === 404 ? { kind: "missing" } : { kind: "error", message: e instanceof ScoutApiError ? e.message : "This page couldn’t load. Try again in a moment." });
      },
    );
    // Whether this is the signed-in owner's own page (opens their workspace first). Signed out, or someone else's: the answer is simply no.
    void ownerOfPage(handle, controller.signal).then((mine) => !controller.signal.aborted && setOwn(mine));
    return () => controller.abort();
  }, [handle]);

  useEffect(() => {
    if (load.kind === "ready") document.title = `${load.page.business.name} (@${load.page.business.handle}) on Scout`;
  }, [load]);

  if (load.kind === "ready") {
    const { business, posts } = load.page;
    return (
      <main className="biz biz-ready">
        <Bar />
        <section className="biz-head" aria-labelledby="biz-name">
          <Avatar business={business} size="lg" />
          <div>
            <h1 id="biz-name">{business.name}</h1>
            <p className="biz-handle">@{business.handle}{business.city ? ` · ${business.city}` : ""}</p>
            {business.bio && <p className="biz-bio">{business.bio}</p>}
            <p className="biz-count">{posts.length} {posts.length === 1 ? "reel" : "reels"}</p>
            {own ? (
              <button type="button" className="text-link" aria-expanded={editing} onClick={() => setEditing((e) => !e)}>{editing ? "Close" : "Edit your page"}</button>
            ) : (
              <div className="pin-action biz-make"><a className="btn btn-primary" href="/app/sign-in">Make your own reel</a></div>
            )}
          </div>
        </section>
        {own && editing && <EditPage business={business} onSaved={(page) => { setLoad({ kind: "ready", page }); setEditing(false); }} />}
        {posts.length === 0 ? (
          <p className="feed-note">{own ? "Nothing posted yet. Post a finished reel from its share menu." : "No reels posted yet."}</p>
        ) : (
          <ul className="biz-grid">
            {posts.map((post) => (
              <li key={post.id} className="biz-tile">
                <a className="tile" href={feedHref({ handle: business.handle, post: post.id })} aria-label={`Watch: ${post.caption}`}>
                  <img src={apiUrl(post.posterPath)} alt="" width={360} height={640} loading="lazy" />
                  <span className="tile-meta">{seconds(post.durationSeconds)}</span>
                  {post.replay && <span className="chip tile-chip">Replay</span>}
                </a>
                <p className="tile-caption">{post.caption}</p>
                {own && (
                  <button
                    type="button"
                    className="text-link"
                    onClick={() => {
                      if (!confirm("Take this reel off Scout? The link stops working for everyone.")) return;
                      void api.takeDown(post.id).then(() => setLoad({ kind: "ready", page: { business, posts: posts.filter((p) => p.id !== post.id) } }), () => undefined);
                    }}
                  >
                    Take down
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    );
  }
  return (
    <main className="biz">
      <Bar />
      {load.kind === "loading" && <p className="feed-note" role="status">Loading…</p>}
      {load.kind === "missing" && (
        <div className="feed-empty">
          <h1>There is no business with that name on Scout.</h1>
          <p>The link may be mistyped, or the business hasn’t posted yet.</p>
          <a className="btn btn-primary" href={feedHref()}>See the feed</a>
        </div>
      )}
      {load.kind === "error" && <p className="feed-note" role="alert">{load.message}</p>}
    </main>
  );
}

function Bar() {
  return (
    <header className="feed-bar">
      <a className="feed-brand" href="/"><Bird size={28} />Scout</a>
      <a className="text-link" href={feedHref()}>Feed</a>
    </header>
  );
}

function EditPage({ business, onSaved }: { business: BusinessPage["business"]; onSaved: (page: BusinessPage) => void }) {
  const [bio, setBio] = useState(business.bio ?? "");
  const [logo, setLogo] = useState<string | null | undefined>(undefined); // undefined: leave as it is
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { page } = await api.editPage({ bio, ...(logo === undefined ? {} : { logo }) });
      if (page) onSaved(page);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="biz-edit" onSubmit={(e) => void save(e)}>
      <label className="biz-field">
        About your business
        <textarea rows={3} maxLength={160} value={bio} onChange={(e) => setBio(e.target.value)} />
      </label>
      <label className="biz-field">
        Logo
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) logoDataUrl(file).then((url) => { setLogo(url); setError(""); }, (err: Error) => setError(err.message));
          }}
        />
      </label>
      {business.logoPath && logo !== null && <button type="button" className="text-link" onClick={() => setLogo(null)}>Remove logo</button>}
      {logo === null && <p role="status">The logo will be removed when you save.</p>}
      {typeof logo === "string" && <p role="status">New logo ready. Save to use it.</p>}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save page"}</button>
    </form>
  );
}
