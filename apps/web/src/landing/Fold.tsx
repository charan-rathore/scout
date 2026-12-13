import { useEffect, useState, type ReactNode } from "react";

/**
 * A section that waits behind one line until someone asks for it. The landing page leads with the use case; the longer
 * explanations (nine tabs vs one sentence, the scroll story) open on click, or straight away when a link points at them
 * (the nav's "How it works" goes to #story). Nothing inside renders until it is opened, so a closed fold costs nothing.
 */
export function Fold({ id, title, teaser, children }: { id: string; title: string; teaser: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const check = () => {
      if (location.hash !== `#${id}`) return;
      setOpen(true);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    };
    const follow = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest(`a[href="#${id}"]`) && location.hash === `#${id}`) check();
    };
    check();
    document.addEventListener("click", follow);
    addEventListener("hashchange", check);
    return () => {
      document.removeEventListener("click", follow);
      removeEventListener("hashchange", check);
    };
  }, [id]);
  return (
    <section id={id} className={`fold${open ? " is-open" : ""}`} aria-label={title}>
      <button type="button" className="fold-head" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen((o) => !o)}>
        <span className="fold-title">{title}</span>
        <span className="fold-teaser">{teaser}</span>
        <span className="fold-icon" aria-hidden="true">{open ? "−" : "+"}</span>
      </button>
      {open && <div id={`${id}-body`} className="fold-body">{children}</div>}
    </section>
  );
}
