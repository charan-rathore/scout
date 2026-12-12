import type { CSSProperties } from "react";
import type { StoryShot } from "@scout/contracts";
import { BEAT } from "./StoryboardPlayer";

const TILTS = [-3.5, 2.5, -1.5, 3, -2.5, 2, -3];
/** Cards per row on a wide screen; the trail runs left to right, then back, like a road. */
const ACROSS = 3;
const GHOSTS = 6;

/** A dashed loop from one card to the next. */
function Link() {
  return (
    <svg className="trail-link" viewBox="0 0 72 48" aria-hidden="true">
      <path d="M5 27C17 8 40 4 42 22c1 14-14 14-12 2 3-16 25 10 37-2" />
      <circle cx="5" cy="27" r="3.5" />
      <circle cx="67" cy="22" r="3.5" />
    </svg>
  );
}
function Spark() {
  return (
    <svg className="trail-doodle is-spark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 19 2 12M14 13V3M21 18l8-7" />
    </svg>
  );
}
function Heart() {
  return (
    <svg className="trail-doodle is-heart" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M16 27C5 19 3 10 10 7c3-1 6 1 6 5 0-4 3-6 6-5 7 3 5 12-6 20Z" />
    </svg>
  );
}

/**
 * The reel's pictures as photos along a trail, one per shot, filling in as each is made.
 * With no shots yet, empty frames show that the script is being written.
 */
export function PhotoTrail({ shots, stills = {}, painting, lang }: {
  shots?: StoryShot[];
  stills?: Record<number, string>;
  painting?: number;
  lang?: string;
}) {
  const stops: Array<StoryShot | undefined> = shots ? [...shots].sort((a, b) => a.n - b.n) : Array.from({ length: GHOSTS });
  return (
    <ol className="trail" aria-label={shots ? "Your reel, picture by picture" : "Writing your reel"} aria-busy={!shots}>
      {stops.map((shot, i) => {
        const row = Math.floor(i / ACROSS);
        const along = i % ACROSS;
        const backwards = row % 2 === 1;
        const next = i === stops.length - 1 ? undefined : along === ACROSS - 1 ? "down" : backwards ? "left" : "right";
        const still = shot ? stills[shot.n] : undefined;
        const busy = !shot || (painting === shot.n && !still);
        return (
          <li key={shot?.n ?? i} data-next={next}
            style={{ "--col": backwards ? ACROSS - along : along + 1, "--row": row + 1, "--tilt": `${TILTS[i % TILTS.length]}deg` } as CSSProperties}>
            <figure className="polaroid">
              <div className="polaroid-photo" data-busy={busy || undefined}>
                {still && shot ? <img src={still} alt={shot.visual} width={720} height={1280} />
                  : <p>{!shot ? "" : painting === shot.n ? "Making this picture…" : shot.visual}</p>}
              </div>
              <figcaption>
                {shot ? <><b>{BEAT[shot.beat]}</b><span lang={lang}>{shot.voiceover}</span></> : <><i /><i /></>}
              </figcaption>
            </figure>
            {i % 3 === 1 && <Spark />}
            {shot && i === stops.length - 1 && <Heart />}
            {next && <Link />}
          </li>
        );
      })}
    </ol>
  );
}
