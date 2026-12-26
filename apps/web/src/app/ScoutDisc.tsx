import { Bird } from "../landing/Bird";

/** Scout on his disc while he is busy: listening rings that swell with the voice, or an arc turning while he works. */
export function ScoutDisc({ state }: { state: "connecting" | "listening" | "thinking" | "speaking" }) {
  return (
    <div className="scout-disc" data-state={state} aria-hidden="true">
      <i />
      <Bird size={160} tile={false} follow pose={state === "thinking" ? "sit" : "stand"} />
    </div>
  );
}
