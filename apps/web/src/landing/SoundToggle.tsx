import { useState } from "react";
import { play, setSound, soundOn } from "../lib/sound";

/** Sound is off until the person asks for it; the click that turns it on is what unlocks audio. */
export function SoundToggle() {
  const [on, setOn] = useState(soundOn());
  return (
    <button
      type="button"
      className="sound-toggle"
      aria-pressed={on}
      aria-label={on ? "Turn sound off" : "Turn sound on"}
      onClick={() => {
        setSound(!on);
        setOn(!on);
        if (!on) setTimeout(() => play("tick"), 60);
      }}
    >
      <svg viewBox="0 0 20 20" aria-hidden width="16" height="16">
        <path d="M3 8h3l4-3v10l-4-3H3z" fill="currentColor" />
        {on ? (
          <path d="M13 7.5a3.5 3.5 0 0 1 0 5M15 5.5a6.5 6.5 0 0 1 0 9" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        ) : (
          <path d="M13 8l4 4M17 8l-4 4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        )}
      </svg>
    </button>
  );
}
