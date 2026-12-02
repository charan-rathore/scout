import type { TaskKind } from "@scout/contracts";
import "../styles/ledger.css";

/**
 * One block for "what you asked, where Scout went, what it cost": the spoken request, the scope as a
 * sentence, a trail with one row per source, the revision diff (git-style + / = lines) and the receipt.
 * Replaces three loose rows (heard, diff chips, receipt line) that read like debug output.
 */

export type TrailRow = {
  kind: TaskKind;
  label: string;
  count: number;
  state: { label: string; tone: string; why?: string } | null;
};

const SOURCE: Record<TaskKind, { name: string; mark?: string }> = {
  comparable_ads: { name: "Meta Ad Library" },
  consumer_discussions: { name: "Reddit", mark: "/marks/reddit.png" },
  price_check: { name: "Amazon.in", mark: "/marks/amazon.png" },
};

/** "+" added, "=" kept, "↺" will run again, "−" set aside. */
export function diffGlyph(line: string): { g: string; tone: string } {
  if (/retained|kept|restored|reused/i.test(line)) return { g: "=", tone: "kept" };
  if (/refresh|will run|re-run/i.test(line)) return { g: "↺", tone: "run" };
  if (/removed|dropped|set aside|cleared/i.test(line)) return { g: "−", tone: "out" };
  return { g: "+", tone: "new" };
}

export function RunLedger({ said, revision, scope, trail, diff, receipt, running }: {
  said?: string;
  revision: number;
  scope: string[];
  trail: TrailRow[];
  diff: string[];
  receipt: string[];
  running: boolean;
}) {
  return (
    <section className={`ledger ${running ? "is-running" : ""}`} aria-label="What Scout did with your request">
      <div className="ledger-said">
        <span className="ledger-k">{revision > 1 ? `Rewind · revision ${revision}` : "You said"}</span>
        {said ? <q>{said}</q> : null}
        {scope.length > 0 && (
          <p className="ledger-scope">
            Looking for{" "}
            {scope.map((c, i) => (
              <span key={c}>
                {i > 0 && <i aria-hidden> · </i>}
                <b>{c}</b>
              </span>
            ))}
          </p>
        )}
      </div>

      <ol className="ledger-trail" aria-label="Where Scout looked">
        {trail.map((r, i) => {
          const s = SOURCE[r.kind];
          const tone = r.state?.tone ?? "new";
          return (
            <li key={r.kind} className={`trail trail-${tone}`} style={{ animationDelay: `${i * 90}ms` }} title={r.state?.why}>
              <span className="trail-mark" aria-hidden>
                {s.mark ? <img src={s.mark} alt="" /> : <span>{s.name.slice(0, 1)}</span>}
              </span>
              <span className="trail-what">
                <b>{r.label}</b>
                <span>{s.name}</span>
              </span>
              <span className="trail-state num">
                {tone === "run" ? (
                  <span className="trail-dots" aria-label="Searching">
                    Searching<i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <>
                    {r.count > 0 && <em>{r.count}</em>}
                    {r.state?.label ?? "Planned"}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>

      {diff.length > 0 && (
        <ul className="ledger-diff" aria-label="What changed from the last revision">
          {diff.map((line) => {
            const d = diffGlyph(line);
            return (
              <li key={line} className={`d-${d.tone}`}>
                <span aria-hidden>{d.g}</span>
                {line.replace(/\.$/, "")}
              </li>
            );
          })}
        </ul>
      )}

      {receipt.length > 0 && (
        <footer className="ledger-receipt num" aria-label="Run receipt">
          {receipt.map((r) => (
            <span key={r}>{r}</span>
          ))}
        </footer>
      )}
    </section>
  );
}
