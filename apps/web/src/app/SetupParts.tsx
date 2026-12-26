/* Scout's bubble on the setup screens. */
import type { ReactNode } from "react";
import { Bird } from "../landing/Bird";
import "../styles/setup.css";

export type Gaze = "scan" | "left" | "right" | undefined;

/** Scout and what it is saying. A live caption keeps one box however long Scout talks, and isn't read out twice. */
export function SayBubble({ children, look, live, listening }: { children: ReactNode; look?: Gaze; live?: boolean; listening?: boolean }) {
  return (
    <div className={listening ? "setup-say is-listening" : "setup-say"}>
      <span className="setup-say-bird"><Bird size={44} tile={false} look={look} title="Scout" /></span>
      <div className={live ? "setup-bubble is-live" : "setup-bubble"} aria-live={live ? "off" : "polite"}><div>{children}</div></div>
    </div>
  );
}
