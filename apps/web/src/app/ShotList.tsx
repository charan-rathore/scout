import type { BusinessProfile, InvestigationView, Storyboard, StoryClaim, StoryShot } from "@scout/contracts";
import { checkStoryboard } from "@scout/creative/checks";
import { publicSource } from "../lib/workflow";
import { BEAT } from "./StoryboardPlayer";
import type { StoryboardImages } from "./StoryboardImages";

/** Where a claim in the script came from: the customer review or the research evidence, and its public page when there is one. */
export function claimSource(claim: StoryClaim, view: InvestigationView, profile: BusinessProfile | null) {
  const evidence = view.evidence.find(({ id }) => id === claim.evidenceId);
  const reviews = profile?.customerVoice.flatMap((theme) => theme.quotes) ?? [];
  const normalise = (text: string) => text.toLowerCase().normalize("NFKC").replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
  const fragments = claim.quote.split(/…|\.{3}/).map(normalise).filter(Boolean);
  const review = reviews.find(({ text }) => {
    let rest = normalise(text);
    return fragments.length > 0 && fragments.every((fragment) => {
      const index = rest.indexOf(fragment);
      if (index < 0) return false;
      rest = rest.slice(index + fragment.length);
      return true;
    });
  });
  const isReview = claim.source === "customer_voice";
  return {
    name: isReview ? review?.source ?? "Customer review" : evidence?.title ?? "Research evidence",
    replay: evidence?.provenance.mode === "replay",
    url: !isReview && publicSource(evidence?.url),
    listing: isReview && review && profile?.sources.some(({ mode }) => mode === "live") && publicSource(profile.mapsUrl),
  };
}

function ClaimSource({ claim, view, profile }: { claim: StoryClaim; view: InvestigationView; profile: BusinessProfile | null }) {
  const source = claimSource(claim, view, profile);
  return (
    <li>
      <strong>{claim.text}</strong>
      <figure>
        <blockquote>“{claim.quote}”</blockquote>
        <figcaption>{source.name}{source.replay && " · Replay evidence"}</figcaption>
      </figure>
      {source.url && <a href={source.url} target="_blank" rel="noreferrer">Open research source</a>}
      {source.listing && <a href={source.listing} target="_blank" rel="noreferrer">Open Google Maps listing</a>}
    </li>
  );
}

function Camera() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 8h3l1.5-2h7L17 8h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

const inOrder = (board: Storyboard) => [...board.shots].sort((a, b) => a.n - b.n);

/** "Hook · 0 to 5 s" for every shot, in order. */
export function shotTimes(board: Storyboard) {
  let start = 0;
  return inOrder(board).map((shot) => {
    const from = start;
    start += shot.seconds;
    return { shot, time: `${BEAT[shot.beat]} · ${from} to ${start} s` };
  });
}

/**
 * The reel as a list of shots: its picture, the spoken line, what is on screen and where the line came from.
 * A row opens in place for the receipts and the one thing that can be changed on a shot, its missing picture.
 * With no board yet, empty rows show that the script is being written.
 */
export function ShotList({ board, stills = {}, images, view, profile }: {
  board?: Storyboard;
  stills?: Record<number, string>;
  images?: StoryboardImages;
  view?: InvestigationView;
  profile?: BusinessProfile | null;
}) {
  if (!board || !view) {
    return (
      <ol className="shots is-writing" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => <li key={n} className="shot is-ghost"><span className="shot-frame" /><span><i /><i /><i /></span></li>)}
      </ol>
    );
  }
  const report = checkStoryboard(board);
  const painting = images?.batch?.busy ? images.batch.painting : undefined;
  return (
    <ol className="shots" aria-label="Your reel, shot by shot">
      {shotTimes(board).map(({ shot, time }, i) => {
        const still = stills[shot.n];
        const busy = painting === shot.n && !still;
        const pace = report.pace[i]!;
        const source = shot.claims[0] && claimSource(shot.claims[0], view, profile ?? null);
        // Saved stills are kept as they are (the image route returns the saved one), so only a shot without a picture offers to make one.
        const makeOne = !!images?.status?.available && !images.status.ready.includes(shot.n);
        const open = !!shot.onScreenText || shot.claims.length > 0 || makeOne;
        const row = (
          <>
            <span className="shot-frame" data-busy={busy || undefined} data-empty={!still || undefined}>
              {still ? <img src={still} alt="" width={720} height={1280} /> : <Camera />}
              {busy && <span className="sr-only">Making this picture…</span>}
            </span>
            <span className="shot-words">
              <b>{time}</b>
              <strong lang={board.language}>“{shot.voiceover}”</strong>
              <span>{shot.visual}</span>
              {pace.fast && <span className="shot-warn">{pace.words} words in {shot.seconds} s · room for {pace.room}</span>}
              {source && <small>{source.name}{source.replay && " · replay"}</small>}
            </span>
          </>
        );
        return (
          <li key={shot.n} className="shot-item">
            {open ? (
              <details>
                <summary className="shot">{row}</summary>
                <ShotMore shot={shot} view={view} profile={profile ?? null} makeOne={makeOne} images={images} />
              </details>
            ) : <div className="shot">{row}</div>}
          </li>
        );
      })}
    </ol>
  );
}

function ShotMore({ shot, view, profile, makeOne, images }: {
  shot: StoryShot; view: InvestigationView; profile: BusinessProfile | null; makeOne: boolean; images?: StoryboardImages;
}) {
  return (
    <div className="shot-more">
      {shot.onScreenText && <p><b>On screen</b> {shot.onScreenText}</p>}
      {shot.claims.length > 0 && (
        <ul className="shot-receipts" aria-label={`Sources for shot ${shot.n}`}>
          {shot.claims.map((claim, i) => <ClaimSource key={i} claim={claim} view={view} profile={profile} />)}
        </ul>
      )}
      {makeOne && (
        <button type="button" className="text-link" disabled={images?.batch?.busy} onClick={() => void images?.generateOne(shot.n)}>
          {images?.batch?.painting === shot.n && images.batch.busy ? "Making this picture…" : "Make this picture only"}
        </button>
      )}
    </div>
  );
}
