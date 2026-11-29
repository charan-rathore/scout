import { useEffect, useState } from "react";
import { Skater, SoundToggle } from "../components/Skater";
import { setSound, soundOn } from "../lib/sound";

/**
 * The page's rhythm track: a skater rides a thin rail along the bottom edge as you scroll. Each
 * section is a rail mark, and crossing one makes the skater ollie (with a click if sound is on).
 * It never covers content: 56 px, no pointer events except the sound button, and it hides under
 * the closing band so the last call to action stands alone.
 */
export function ScrollRider({ dark }: { dark: boolean }) {
  const [progress, setProgress] = useState(0);
  const [pops, setPops] = useState(0);
  const [marks, setMarks] = useState<number[]>([]);
  const [hidden, setHidden] = useState(false);
  const [sound, setSoundState] = useState(soundOn());

  useEffect(() => {
    const sections = () => [...document.querySelectorAll<HTMLElement>("main > section, main > .story-pin, main > div > section")];
    const measure = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      setMarks(sections().map((s) => Math.min(1, Math.max(0, s.offsetTop / Math.max(1, max)))).filter((m) => m > 0.02 && m < 0.98));
    };
    let crossed = -1;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      const p = scrollY / Math.max(1, max);
      setProgress(p);
      const idx = sections().filter((s) => s.getBoundingClientRect().top < innerHeight * 0.5).length;
      if (crossed >= 0 && idx !== crossed) setPops((n) => n + 1);
      crossed = idx;
      const closing = document.querySelector(".closing")?.getBoundingClientRect();
      setHidden(!!closing && closing.top < innerHeight - 40);
    };
    measure();
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", measure);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", measure);
    };
  }, []);

  return (
    <div className={`scroll-rider ${dark ? "is-dark" : ""} ${hidden ? "is-hidden" : ""}`} aria-hidden={hidden}>
      <Skater progress={progress} pops={pops} marks={marks} tone={dark ? "cream" : "ink"} label="Page progress" />
      <SoundToggle
        on={sound}
        onChange={(v) => {
          setSound(v);
          setSoundState(v);
        }}
      />
    </div>
  );
}
