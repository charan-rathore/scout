import { useEffect, useRef, useState } from "react";
import { springEasing } from "../lib/motion";

/** Only numbers the code can stand behind. Each is checked by the test suite or true by construction. */
const STATS = [
  { value: "2", of: "/3", label: "searches when you change your mind, instead of starting over", note: "recorded walkthrough" },
  { value: "0", of: "", label: "new searches to bring back an earlier version", note: "every revision is kept" },
  { value: "100", of: "%", label: "of findings link to their source. No link, no finding.", note: "enforced in code" },
  { value: "90", of: "+", label: "automated checks run on every change before it ships", note: "CI on GitHub" },
];

/** Odometer: each digit is a column of 0–9 that rolls to its value on a real spring (CSS linear() easing). */
export function Odometer({ value, go, delay = 0 }: { value: string; go: boolean; delay?: number }) {
  return (
    <span className="odo" aria-label={value}>
      {value.split("").map((ch, i) => {
        if (!/\d/.test(ch)) return <span key={i}>{ch}</span>;
        const d = Number(ch);
        return (
          <span key={i} className="odo-col" aria-hidden style={{ width: go && d === 1 ? "0.36em" : "0.52em" }}>
            <span className="odo-reel" style={{ transform: `translateY(${go ? -d * 10 : 0}%)`, transitionDelay: `${delay + i * 90}ms` }}>
              {Array.from({ length: 10 }, (_, k) => (
                <span key={k}>{k}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

export function Metrics() {
  const ref = useRef<HTMLElement>(null);
  // With reduced motion the numbers are simply there; otherwise they roll in once the row is on screen.
  const [go, setGo] = useState(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setGo(true), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section className="metrics" ref={ref} aria-label="Numbers" style={{ ["--odo-ease" as string]: springEasing(11, 0.55, 1.2, 60) }}>
      {STATS.map((s, i) => (
        <div key={s.label} className="metric">
          <p className="metric-n num">
            <Odometer value={s.value} go={go} delay={i * 120} />
            <span className="metric-of">{s.of}</span>
          </p>
          <p className="metric-l">{s.label}</p>
          <p className="metric-note">{s.note}</p>
        </div>
      ))}
    </section>
  );
}
