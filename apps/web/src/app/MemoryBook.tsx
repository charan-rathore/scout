import { useEffect, useRef, useState } from "react";
import type { MemoryBook as Book } from "@scout/contracts";
import { api } from "../lib/api";
import { download, zip } from "../lib/zip";
import { Markdown } from "./Markdown";

/** `#memory` is the front page; `#memory-<slug>` is one page, so Back walks the links the owner followed. */
const pageInHash = () => /^#memory(?:-([a-z0-9-]+))?$/.exec(location.hash);
const hrefFor = (slug: string) => (slug === "index" ? "#memory" : `#memory-${slug}`);

/**
 * "Scout's memory": what the owner said, asked and did, and what Scout made for them, as linked pages. The server compiles
 * them each time they are read. The owner can follow the links, download the pages, or make Scout forget.
 */
export default function MemoryBook() {
  const section = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(() => Boolean(pageInHash()));
  const [slug, setSlug] = useState(() => pageInHash()?.[1] ?? "index");
  const [book, setBook] = useState<Book>();
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const follow = () => {
      const found = pageInHash();
      if (!found) return;
      setSlug(found[1] ?? "index");
      setOpen(true);
      section.current?.scrollIntoView({ block: "start" });
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setError("");
    api.memoryBook().then((next) => !cancelled && setBook(next), () => !cancelled && setError("Scout's memory can't be reached right now."));
    return () => { cancelled = true; };
  }, [open, version]);

  const page = book?.pages.find((p) => p.slug === slug) ?? book?.pages.find((p) => p.slug === "index");

  const save = () => {
    if (book) download("scout-memory.zip", zip(book.pages.map((p) => ({ path: `scout-memory/${p.slug}.md`, content: p.markdown }))));
  };
  const forget = async (what: () => Promise<unknown>, question: string) => {
    if (!confirm(question)) return;
    try {
      await what();
      history.replaceState(null, "", "#memory");
      setSlug("index");
      setVersion((v) => v + 1);
    } catch {
      setError("Scout couldn't forget that just now. Try again.");
    }
  };

  return (
    <details className="bp-memory" id="memory" ref={section} open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary><span>Scout's memory</span></summary>
      <div className="bp-memory-content">
        {error && <p className="creative-error" role="alert">{error}</p>}
        {!book && !error && <p role="status">Reading your memory…</p>}
        {book && page && (
          <>
            <article className="bp-memory-page"><Markdown source={page.markdown} pageHref={hrefFor} /></article>
            <div className="bp-memory-actions">
              <button type="button" className="btn btn-quiet" onClick={save}>Download all pages</button>
              {/^(call|ad|research)-/.test(page.slug) && (
                <button type="button" className="account-text-action"
                  onClick={() => void forget(() => api.forgetMemoryPage(page.slug), "Forget everything on this page? This can't be undone.")}>
                  Forget this page
                </button>
              )}
              {book.events > 0 && (
                <button type="button" className="account-text-action"
                  onClick={() => void forget(() => api.forgetAll(), "Forget everything Scout remembers about this shop? Your research and reels stay. This can't be undone.")}>
                  Forget everything
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
