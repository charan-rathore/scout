import { useEffect, useState } from "react";

/**
 * One line in two languages, never mixed: English first, long enough to read, then the Hindi fades in over it, and they
 * keep taking turns. Hinglish on a button reads as neither; a reader of either language gets a whole sentence.
 * Screen readers hear both at once (the hidden copy carries the pair), and reduced motion shows them stacked.
 */
export function Bilingual({ en, hi, ms = 4200, as: Tag = "span", className = "" }: { en: string; hi: string; ms?: number; as?: "span" | "b" | "small" | "h1" | "p"; className?: string }) {
  const [hindi, setHindi] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setHindi((h) => !h), ms);
    return () => clearInterval(t);
  }, [ms]);
  return (
    <Tag className={`bi ${className}`} aria-label={`${en} / ${hi}`}>
      <span className={`bi-line${hindi ? "" : " is-on"}`} lang="en" aria-hidden="true">{en}</span>
      <span className={`bi-line${hindi ? " is-on" : ""}`} lang="hi" aria-hidden="true">{hi}</span>
    </Tag>
  );
}
