/** Local, opt-in observation via window.addEventListener("scout:turn", ...).
 * Only named milestones and elapsed time cross this boundary. No persistent log. */
type Stage = "permission" | "capture" | "end" | "final" | "intent" | "research" | "evidence"
  | "result" | "memory" | "failed" | "quiet" | "ackRequest" | "ackAudio" | "tts" | "audio"
  | "fallback" | "interrupt" | "stopped";
export type Turn = (stage: Stage) => void;
let id = 0;
export function beginTurn(surface: "shop" | "workspace", input: "browser" | "recorder"): Turn {
  const turn = ++id;
  const zero = performance.now();
  const seen = new Set<Stage>();
  const mark: Turn = stage => {
    if (seen.has(stage) || seen.has("stopped")) return;
    seen.add(stage);
    const detail = { turn, surface, input, stage, seq: seen.size, ms: performance.now() - zero };
    window.dispatchEvent(new CustomEvent("scout:turn", { detail }));
  };
  mark("permission");
  return mark;
}
