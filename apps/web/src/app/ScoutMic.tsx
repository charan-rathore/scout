import { forwardRef, useRef, type MouseEvent } from "react";
import { Bird } from "../landing/Bird";
import { VoiceHalo } from "./VoiceHalo";
import "../styles/voice-orb.css";

/** Scout's voice button: 264 px, the bird in the middle and the voice ring around it. */
export const SCOUT_MIC_SIZE = 340;

/**
 * Scout itself is the voice button, everywhere the owner can talk to it. Waiting, it sits with its legs tucked and keeps
 * watch; tapped, it chirps and stands to listen while the owner's voice flows around it (VoiceHalo).
 */
export const ScoutMic = forwardRef<HTMLButtonElement, {
  listening: boolean;
  pending?: boolean;
  disabled?: boolean;
  /** The button's name while it waits. */
  label?: string;
  describedBy?: string;
  onToggle: (event: MouseEvent<HTMLButtonElement>) => void;
}>(function ScoutMic({ listening, pending = false, disabled, label = "Start speaking", describedBy, onToggle }, ref) {
  const level = useRef(0);
  return (
    <button
      type="button"
      ref={ref}
      className={`voice-orb${listening ? " is-live" : ""}`}
      data-space-ok
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={listening}
      aria-label={listening || pending ? "Stop listening" : label}
      aria-describedby={describedBy}
    >
      <VoiceHalo active={listening} size={SCOUT_MIC_SIZE} innerRadius={112} levelRef={level} />
      <Bird size={320} tile={false} follow pose={listening || pending ? "stand" : "sit"} voice={level} />
    </button>
  );
});
