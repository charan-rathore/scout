import { useId, useMemo, useState } from "react";
import { compileRules } from "@scout/compiler";
import { TASK_LABEL, type ResearchOp } from "@scout/contracts";

const EXAMPLES = [
  "Yeh opening interesting hai. Find similar sunscreen ads and check if customers complain about white cast.",
  "What do customers say about sticky moisturisers? Show competitor ads too.",
  "Indian face wash ads under ₹300, not Himalaya",
];
/** Short labels for the try chips; clicking fills in the full sentence. */
const LABELS = ["Yeh opening interesting hai… similar sunscreen ads", "Sticky moisturiser complaints", "Face wash ads under ₹300"];

/** What the compiler understood, as chips. Runs Scout's real intent compiler in the browser. */
function understood(op: ResearchOp | null): Array<{ k: string; v: string; tone?: "forest" | "plum" }> {
  if (!op) return [];
  if (op.operation === "clarify") return [{ k: "I'd ask", v: op.question, tone: "plum" }];
  if (op.operation !== "create_investigation") return [];
  const s = op.scope;
  return [
    { k: "Category", v: s.category },
    ...s.topics.map((t) => ({ k: "Angle", v: t })),
    ...(s.brandOrigin === "indian" ? [{ k: "Brands", v: "Indian only" }] : []),
    ...(s.priceMax ? [{ k: "Under", v: `₹${s.priceMax}` }] : []),
    ...s.exclude.map((x) => ({ k: "Not", v: x, tone: "plum" as const })),
    ...op.requestedTasks.map((t) => ({ k: "Will research", v: TASK_LABEL[t], tone: "forest" as const })),
  ];
}

export function AskBox({ onFocusChange, compact = false }: { onFocusChange?: (el: HTMLElement | null) => void; compact?: boolean }) {
  const id = useId();
  const [text, setText] = useState("");
  const op = useMemo(() => {
    if (text.trim().length < 8) return null;
    try {
      return compileRules(text);
    } catch {
      return null;
    }
  }, [text]);
  const chips = understood(op);
  const go = (t = text) => {
    const q = t.trim() || EXAMPLES[0]!;
    location.href = `/app/sign-in?q=${encodeURIComponent(q)}`;
  };

  return (
    <form
      className={`askbox ${compact ? "is-compact" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        go();
      }}
    >
      <label htmlFor={id} className="sr-only">
        What did you just notice?
      </label>
      <div className="askbox-field">
        <span className="askbox-mic" aria-hidden>
          <i />
          <i />
          <i />
        </span>
        <textarea
          id={id}
          rows={1}
          value={text}
          placeholder="Yeh opening interesting hai… find similar ads"
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => onFocusChange?.(e.currentTarget)}
          onBlur={() => onFocusChange?.(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              go();
            }
          }}
        />
        <button className="btn btn-primary askbox-go">Research it</button>
      </div>
      <div className="askbox-under" aria-live="polite">
        {chips.length ? (
          <ul className="askbox-chips">
            {chips.map((c, i) => (
              <li key={`${c.k}${c.v}`} className={`chip ${c.tone ? `chip-${c.tone}` : ""}`} style={{ animationDelay: `${i * 35}ms` }}>
                <span>{c.k}</span>
                {c.v}
              </li>
            ))}
          </ul>
        ) : (
          <ul className="askbox-try">
            <li>Try</li>
            {EXAMPLES.slice(0, compact ? 2 : 3).map((e, i) => (
              <li key={e}>
                <button type="button" title={e} onClick={() => setText(e)}>
                  {LABELS[i]}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
}
