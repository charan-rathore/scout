/**
 * The moment Scout captures: a phone playing a sponsored Reel, built to read as a real device at a
 * glance. Titanium band with side buttons, Dynamic Island, a live status bar, and a Reels UI over a
 * studio product shot: a sunscreen tube with a light sweep, and a before/after swatch that answers
 * "white cast" in the ad's own visual language. The scrubber marks 0:03, the second Scout froze.
 *
 * Brand, handle and numbers are invented (labelled on the set as an illustration).
 */
export const PHONE = { w: 236, h: 492 };
/** Where the captured moment sits on the scrubber, in phone coordinates (threads start here). */
export const PHONE_PIN = { x: 18 + (PHONE.w - 36) * 0.2, y: PHONE.h - 30 };

const Heart = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8 3.6 4.5 7.1 4.5c2 0 3.6 1.1 4.9 2.9 1.3-1.8 2.9-2.9 4.9-2.9 3.5 0 5.6 3.5 4.4 6.8-1.8 4.6-9.3 9.2-9.3 9.2z" />
  </svg>
);
const Bubble = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M20.5 11.6a8.5 8.5 0 0 1-12.4 7.6L3.5 20.5l1.3-4.4A8.5 8.5 0 1 1 20.5 11.6z" />
  </svg>
);
const Send = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M21 3 3 10.2l7 2.8 2.8 7L21 3zM10 13l5-5" />
  </svg>
);

export function AdPhone({ captured }: { captured: boolean }) {
  return (
    <div className="ph" style={{ width: PHONE.w, height: PHONE.h }}>
      <i className="ph-btn ph-btn-a" />
      <i className="ph-btn ph-btn-b" />
      <i className="ph-btn ph-btn-c" />
      <div className="ph-screen">
        {/* the ad itself: a warm studio set */}
        <div className="ph-set">
          <div className="ph-glow" />
          <div className="ph-floor" />
          <div className="ph-tube">
            <div className="ph-tube-cap" />
            <div className="ph-tube-body">
              <b>KESARI</b>
              <span>Invisible gel</span>
              <em>SPF 50 · PA++++</em>
              <i className="ph-sweep" />
            </div>
          </div>
          <div className="ph-swatch" aria-hidden>
            <span className="is-cast">
              <i />
              other
            </span>
            <span>
              <i />
              ours
            </span>
          </div>
          <p className="ph-overlay">
            Tired of the
            <br />
            white cast?
          </p>
        </div>

        {/* Reels chrome */}
        <div className="ph-status">
          <span className="num">9:41</span>
          <span className="ph-icons" aria-hidden>
            <svg viewBox="0 0 18 12">
              <rect x="0" y="8" width="3" height="4" rx="1" />
              <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
              <rect x="10" y="3" width="3" height="9" rx="1" />
              <rect x="15" y="0" width="3" height="12" rx="1" />
            </svg>
            <svg viewBox="0 0 16 12">
              <path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.5zM3.2 6.6a6.8 6.8 0 0 1 9.6 0L11.6 7.8a5.1 5.1 0 0 0-7.2 0L3.2 6.6zM.8 4.2a10.2 10.2 0 0 1 14.4 0L14 5.4a8.5 8.5 0 0 0-12 0L.8 4.2z" />
            </svg>
            <svg viewBox="0 0 26 12">
              <rect x="0.5" y="0.5" width="22" height="11" rx="3.2" fill="none" stroke="currentColor" opacity="0.5" />
              <rect x="2" y="2" width="16" height="8" rx="2" />
              <rect x="23.5" y="4" width="1.8" height="4" rx="0.9" opacity="0.5" />
            </svg>
          </span>
        </div>
        <div className="ph-island" />
        <div className="ph-top">
          <b>Reels</b>
          <svg viewBox="0 0 24 24" aria-hidden>
            <rect x="3" y="6" width="18" height="13" rx="4" />
            <circle cx="12" cy="12.5" r="3.6" />
            <path d="M8.5 6 10 3.8h4L15.5 6" />
          </svg>
        </div>
        <div className="ph-rail" aria-hidden>
          <span>
            <Heart />
            12.4K
          </span>
          <span>
            <Bubble />
            318
          </span>
          <span>
            <Send />
            2.1K
          </span>
          <i className="ph-disc" />
        </div>
        <div className="ph-meta">
          <p className="ph-who">
            <i className="ph-avatar" />
            <b>kesari.skin</b>
            <span className="ph-follow">Follow</span>
          </p>
          <p className="ph-sponsored">Sponsored</p>
          <p className="ph-caption">10-second blend test on real skin ☀️ no cast, no grease…</p>
          <p className="ph-cta">
            Shop now
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </p>
        </div>
        <div className="ph-scrub">
          <i className="ph-played" />
          <i className={`ph-mark ${captured ? "on" : ""}`} />
        </div>
        <div className="ph-home" />
      </div>
      <span className={`ph-chip ${captured ? "on" : ""}`}>Captured at 0:03</span>
    </div>
  );
}
