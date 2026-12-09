import { useEffect, useMemo, useState } from "react";
import type { Storyboard, StoryShot } from "@scout/contracts";
import { checkStoryboard, TARGET_WPS } from "@scout/creative/checks";
import { api } from "../lib/api";

const BEAT: Record<StoryShot["beat"], string> = {
  hook: "Hook", problem: "Problem", product: "Product", proof: "Proof", offer: "Offer", cta: "Call to action",
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const TICK_MS = 100;

/** The saved stills for the shots that have one, as object URLs. A shot without a still shows its visual direction instead. */
function useStills(board: Storyboard, ready: number[] | undefined) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  const key = `${board.id}:${[...(ready ?? [])].sort().join(",")}`;
  useEffect(() => {
    const controller = new AbortController();
    const made: string[] = [];
    setUrls({});
    for (const n of ready ?? []) {
      api.storyboardImage(board.investigationId, board.id, n, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        made.push(url);
        setUrls((now) => ({ ...now, [n]: url }));
      }, () => undefined);
    }
    return () => {
      controller.abort();
      made.forEach((url) => URL.revokeObjectURL(url));
    };
    // `key` stands for the board and the set of ready stills
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

/**
 * Play the storyboard before paying for the render: step through the shots at their planned length, jump to any shot from the
 * timeline, and see the script's checks (hook, pace, length, call to action, unsourced numbers) beside the frame they are about.
 * It is a preview with captions only; the voice and the music are added when the reel is made.
 */
export function StoryboardPlayer({ board, ready, onSelect }: { board: Storyboard; ready: number[] | undefined; onSelect?: (shot: number) => void }) {
  const shots = useMemo(() => [...board.shots].sort((a, b) => a.n - b.n), [board]);
  const report = useMemo(() => checkStoryboard(board), [board]);
  const stills = useStills(board, ready);
  const starts = useMemo(() => shots.reduce<number[]>((acc, s, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + shots[i - 1]!.seconds], []), [shots]);
  const total = report.totalSeconds;

  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => { setT(0); setPlaying(false); }, [board.id]);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setT((now) => Math.min(total, now + TICK_MS / 1000)), TICK_MS);
    return () => clearInterval(timer);
  }, [playing, total]);
  useEffect(() => { if (playing && t >= total) setPlaying(false); }, [playing, t, total]);

  const index = Math.max(0, starts.findLastIndex((start) => start <= Math.min(t, total - 0.001)));
  const shot = shots[index]!;
  const pace = report.pace[index]!;
  const into = Math.min(1, Math.max(0, (t - starts[index]!) / shot.seconds));
  const flagged = (n: number) => report.checks.some((c) => c.level === "warn" && c.shots?.includes(n));

  const notes = report.checks.filter((c) => c.level === "warn");
  const passed = report.checks.filter((c) => c.level === "pass");
  const checkRow = (c: (typeof report.checks)[number]) => (
    <li key={c.id} className={c.level === "pass" ? "is-pass" : "is-warn"}>
      <span aria-hidden>{c.level === "pass" ? "✓" : "!"}</span>
      <span className="sr-only">{c.level === "pass" ? "Passes: " : "Check: "}</span>
      <span>{c.text}</span>
      {c.level === "warn" && c.shots?.[0] !== undefined && (
        <button className="text-link" type="button" onClick={() => jump(Math.max(0, shots.findIndex((s) => s.n === c.shots![0])))}>
          Show shot {c.shots[0]}
        </button>
      )}
    </li>
  );

  function jump(i: number) {
    setT(starts[i]!);
    onSelect?.(shots[i]!.n);
  }
  function toggle() {
    if (!playing && t >= total) setT(0);
    setPlaying((p) => !p);
  }

  return (
    <section className="sb-player" aria-label="Storyboard preview">
      <div className="sb-stage" lang={board.language}>
        {stills[shot.n]
          ? <img src={stills[shot.n]} alt={shot.visual} width={720} height={1280} />
          : <p className="sb-direction"><span>Visual direction</span>{shot.visual}</p>}
        {shot.onScreenText && <p className="sb-band">{shot.onScreenText}</p>}
      </div>

      <div className="sb-side">
        <div className="sb-now" aria-live="polite">
          <p className="sb-beat">Shot {shot.n} of {shots.length} · {BEAT[shot.beat]}</p>
          <blockquote lang={board.language}>{shot.voiceover}</blockquote>
          <p className={`sb-pace${pace.fast ? " is-warn" : ""}`}>
            {pace.words} {pace.words === 1 ? "word" : "words"} in {shot.seconds} s · {pace.wordsPerSecond} a second
            {pace.fast ? ` · room for ${pace.room}` : ""}
          </p>
        </div>

        <div className="sb-controls">
          <button className="btn btn-quiet" type="button" onClick={toggle} aria-pressed={playing}>
            {playing ? "Pause" : t >= total ? "Play again" : t > 0 ? "Resume" : "Play preview"}
          </button>
          <span className="num sb-clock" role="timer" aria-label="Preview time">{clock(t)} / {clock(total)}</span>
        </div>

        <ol className="sb-timeline" aria-label="Shots on a timeline">
          {shots.map((s, i) => (
            <li key={s.n} style={{ flexGrow: s.seconds }}>
              <button type="button" onClick={() => jump(i)} aria-current={i === index ? "step" : undefined}
                aria-label={`Shot ${s.n}, ${BEAT[s.beat]}, ${s.seconds} seconds${flagged(s.n) ? ", has a note" : ""}`}
                className={`${i === index ? "is-on" : ""}${flagged(s.n) ? " is-flagged" : ""}`}>
                <span className="num">{s.n}</span>
                {i === index && <i className="sb-fill" style={{ width: `${into * 100}%` }} aria-hidden />}
              </button>
            </li>
          ))}
        </ol>

        {notes.length > 0 && (
          <div className="sb-notes">
            <h3>{notes.length} {notes.length === 1 ? "note" : "notes"} on the script</h3>
            <ul className="sb-checks" aria-label="Script notes">{notes.map(checkRow)}</ul>
          </div>
        )}
        {passed.length > 0 && (
          <details className="sb-passed">
            <summary>{passed.length} {passed.length === 1 ? "check" : "checks"} passed</summary>
            <ul className="sb-checks" aria-label="Script checks that passed">{passed.map(checkRow)}</ul>
          </details>
        )}
        <p className="sb-note">Preview with captions only. Pace is checked at about {TARGET_WPS} words a second.</p>
      </div>
    </section>
  );
}
