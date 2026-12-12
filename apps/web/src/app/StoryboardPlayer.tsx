import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { Storyboard, StoryShot } from "@scout/contracts";
import { checkStoryboard, TARGET_WPS } from "@scout/creative/checks";
import type { StoryboardImages } from "./StoryboardImages";

export const BEAT: Record<StoryShot["beat"], string> = {
  hook: "Hook", problem: "Problem", product: "Product", proof: "Proof", offer: "Offer", cta: "Call to action",
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const TICK_MS = 100;

/**
 * The script behind the pictures: a phone that plays the stills with captions, beside every shot's voice-over,
 * the receipts for what it claims, and the checks the script passed.
 */
export function ReelStage({ board, label, tag, stills, images, claims }: {
  board: Storyboard;
  label: string;
  tag?: string;
  stills: Record<number, string>;
  images?: StoryboardImages;
  claims: (shot: StoryShot) => ReactNode;
}) {
  const shots = useMemo(() => [...board.shots].sort((a, b) => a.n - b.n), [board]);
  const report = useMemo(() => checkStoryboard(board), [board]);
  const starts = useMemo(() => shots.reduce<number[]>((acc, _shot, i) => [...acc, i === 0 ? 0 : acc[i - 1]! + shots[i - 1]!.seconds], []), [shots]);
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

  const index = shots.length ? Math.max(0, starts.findLastIndex((start) => start <= Math.min(t, total - 0.001))) : 0;
  const shot = shots[index];
  const into = shot ? Math.min(1, Math.max(0, (t - starts[index]!) / shot.seconds)) : 0;
  const notes = report.checks.filter((c) => c.level === "warn");
  const passed = report.checks.filter((c) => c.level === "pass");

  const jump = (i: number) => setT(starts[i]!);
  function toggle() {
    if (!playing && t >= total) setT(0);
    setPlaying((p) => !p);
  }

  return (
    <section className="sbx-set" aria-label="Script and preview">
      <div className="sbx-window">
        <div className="sbx-bar">
          <span className="sbx-url">{label}</span>
          {tag && <span className="sbx-tag">{tag}</span>}
        </div>

        <div className="sbx-body">
          <div className="sbx-phone-col">
            <div className="sbx-phone" lang={board.language}>
              {shot && (
                <>
                  {/* Like the video: a new still arrives over the one before and keeps moving while the preview plays. */}
                  {stills[shot.n] && index > 0 && stills[shots[index - 1]!.n] && (
                    <img key={`under-${shot.n}`} src={stills[shots[index - 1]!.n]} alt="" width={720} height={1280} />
                  )}
                  {stills[shot.n]
                    ? <img key={shot.n} className={`sbx-still ${index % 2 ? "is-pull" : "is-push"}${playing ? " is-playing" : ""}`}
                        style={{ "--shot": `${shot.seconds}s` } as CSSProperties} src={stills[shot.n]} alt={shot.visual} width={720} height={1280} />
                    : <p className="sbx-direction"><span>{images?.batch?.painting === shot.n ? "Making this picture…" : "Visual direction"}</span>{shot.visual}</p>}
                  <ol className="sbx-segs" aria-hidden="true">
                    {shots.map((s, i) => (
                      <li key={s.n} style={{ flexGrow: s.seconds }}><i style={{ transform: `scaleX(${i < index ? 1 : i === index ? into : 0})` }} /></li>
                    ))}
                  </ol>
                  {shot.onScreenText && <p className="sbx-overlay">{shot.onScreenText}</p>}
                  <p className="sbx-caption" aria-live="polite">{shot.voiceover}</p>
                </>
              )}
            </div>
            <div className="sbx-transport">
              <button className="sbx-play" type="button" onClick={toggle} aria-pressed={playing}
                aria-label={playing ? "Pause preview" : t >= total ? "Play preview again" : t > 0 ? "Resume preview" : "Play preview"}>
                <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
              </button>
              <span className="num sbx-clock" role="timer" aria-label="Preview time">{clock(t)} / {clock(total)}</span>
            </div>
          </div>

          <div className="sbx-script">
            <ol className="sbx-shots" aria-label="Script, shot by shot">
              {shots.map((s, i) => {
                const pace = report.pace[i]!;
                const on = i === index;
                // Saved stills are kept as they are (the image route returns the saved one), so only a shot without a picture offers to make one.
                const makeOne = !!images?.status?.available && !images.status.ready.includes(s.n);
                return (
                  <li key={s.n} id={`shot-${s.n}`} className={`sbx-shot${on ? " is-on" : ""}`} aria-current={on ? "step" : undefined}>
                    <button type="button" className="sbx-jump" onClick={() => jump(i)}
                      aria-label={`Shot ${s.n}, ${BEAT[s.beat]}, ${starts[i]} to ${starts[i]! + s.seconds} seconds: ${s.voiceover}`}>
                      <span className="sbx-tc num">{starts[i]}–{starts[i]! + s.seconds} s</span>
                      <span className="sbx-beat">{BEAT[s.beat]}</span>
                      <span className="sbx-vo" lang={board.language}>{s.voiceover}</span>
                      {on && playing && <i className="sbx-fill" style={{ transform: `scaleX(${into})` }} aria-hidden="true" />}
                    </button>
                    {((on && (stills[s.n] || makeOne)) || s.onScreenText || s.claims.length > 0 || pace.fast) && (
                      <div className="sbx-shot-more">
                        {on && stills[s.n] && <p className="sbx-visual">{s.visual}</p>}
                        <div className="sbx-chips">
                          {s.onScreenText && <span className="sbx-chip"><b>On screen</b> {s.onScreenText}</span>}
                          {pace.fast && <span className="sbx-chip is-warn">{pace.words} words in {s.seconds} s · room for {pace.room}</span>}
                        </div>
                        {s.claims.length > 0 && (
                          <details className="sbx-receipts" id={`shot-${s.n}-sources`}>
                            <summary><span aria-hidden="true">✓</span> {s.claims.length} {s.claims.length === 1 ? "receipt" : "receipts"}</summary>
                            <ul>{claims(s)}</ul>
                          </details>
                        )}
                        {on && makeOne && (
                          <button type="button" className="text-link sbx-redo" disabled={images?.batch?.busy} onClick={() => void images?.generateOne(s.n)}>
                            {images?.batch?.painting === s.n ? "Making this picture…" : "Make this picture only"}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="sbx-foot">
          <p className="sbx-ledger">
            <span className="sbx-rev">Revision {board.revision}</span>
            <span className="num">{board.grounding.verified} {board.grounding.verified === 1 ? "claim" : "claims"} checked · {board.grounding.dropped} dropped · {total} s</span>
          </p>
          {notes.length > 0 && (
            <ul className="sbx-notes" aria-label="Notes on the script">
              {notes.map((c) => (
                <li key={c.id}>
                  <span aria-hidden="true">!</span><span className="sr-only">Check: </span>
                  <span>{c.text}</span>
                  {c.shots?.[0] !== undefined && (
                    <button className="text-link" type="button" onClick={() => jump(Math.max(0, shots.findIndex((x) => x.n === c.shots![0])))}>Show shot {c.shots[0]}</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {passed.length > 0 && (
            <details className="sbx-passed">
              <summary>{passed.length} {passed.length === 1 ? "check" : "checks"} passed</summary>
              <ul>{passed.map((c) => <li key={c.id}><span aria-hidden="true">✓</span> {c.text}</li>)}</ul>
            </details>
          )}
        </div>
      </div>
      <p className="sbx-hint">Preview with captions only. Pace is checked at about {TARGET_WPS} words a second; voice and music are added when the video is made.</p>
    </section>
  );
}
