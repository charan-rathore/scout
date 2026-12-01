import { useEffect, useState } from "react";
import { Bird } from "../landing/Bird";
import "../styles/onboarding.css";

/**
 * The wait, with Scout in it: the bird looks left and right as if it is reading, and one short line says what it is doing.
 * Lines advance on a timer and stop on the last one (Scout never claims a step it has not reached is done; the lines describe
 * what is being tried, in order). Screen readers hear each line once.
 */
export function ScoutLoader({ lines, size = 104, every = 2600, compact = false }: {
  lines: readonly string[]; size?: number; every?: number; compact?: boolean;
}) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (lines.length < 2) return;
    const id = setInterval(() => setAt((i) => Math.min(i + 1, lines.length - 1)), every);
    return () => clearInterval(id);
  }, [lines, every]);
  return (
    <div className={compact ? "scout-loader scout-loader-compact" : "scout-loader"} role="status" aria-live="polite" aria-label={lines.length ? undefined : "Loading Scout"}>
      <div className="scout-loader-bird" aria-hidden="true">
        <span className="scout-loader-ring" />
        <Bird size={size} tile={false} look="scan" />
      </div>
      {lines.length > 0 && <p key={at} className="scout-loader-line">{lines[at]}</p>}
      {lines.length > 1 && <ol className="scout-loader-steps" aria-hidden="true">
        {lines.map((line, i) => <li key={line} className={i < at ? "is-done" : i === at ? "is-now" : undefined} />)}
      </ol>}
    </div>
  );
}
