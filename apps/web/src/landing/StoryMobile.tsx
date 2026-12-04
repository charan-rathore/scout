import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "../lib/hooks";
import { play } from "../lib/sound";
import { AdPhone } from "./AdPhone";
import { createLineSkater } from "./skater-line";

/**
 * The phone version of the story. The camera move needs a wide table, so on a phone each chapter
 * is its own card in a vertical scroll, with the skater riding a receipt strip across the top.
 */
const CH = [
  ["Notice", "9:40 pm, Jaipur. A rival's reel opens on the block hitting the cloth, and Meera stops scrolling."],
  ["Say it", "She holds one key and says it in Hinglish, the way she'd tell her cousin."],
  ["Scout searches", "Similar ads and what buyers actually say, inside her budget. Tap a card for its receipt."],
  ["Change your mind", "Next morning: “Only under ₹1,500. Keep the customer research.” Only the ads run again."],
  ["Get the reel", "By 11 she has a brief, a storyboard and a 30-second reel, and every line points to its proof."],
] as const;

const CARDS = [
  ["Comparable ad", "Printed by hand. Not by machine.", "Sanganer Studio · ₹1,299", "Meta Ad Library · via Treg"],
  ["Customer said", "“Colour ran in the first wash. Was it even hand block?”", "r/IndianFashionAddicts", "Reddit search · via Treg"],
  ["Customer said", "“How do I tell real hand block from screen print?”", "r/jaipur", "Reddit search · via Treg"],
  ["Inferred", "5 of 8 buyer posts doubt it's real hand block", "Counted by Scout", "Counted from 5 posts"],
] as const;

function Rider() {
  const g = useRef<SVGGElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = g.current;
    if (!el) return;
    const sk = createLineSkater(el, { fill: "#D3175D" });
    let raf = 0, last = performance.now(), x = -60, ollieIn = 2.2;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const w = el.ownerSVGElement?.clientWidth ?? 390;
      x += dt * 95;
      if (x > w + 80) x = -80;
      ollieIn -= dt;
      if (ollieIn < 0) sk.ollie(), (ollieIn = 4 + Math.random() * 2);
      sk.update(dt, 420);
      el.setAttribute("transform", `translate(${x.toFixed(1)} 118) scale(0.62)`);
      raf = requestAnimationFrame(loop);
    };
    if (reduced) {
      sk.update(0, 0);
      el.setAttribute("transform", "translate(80 118) scale(0.62)");
    } else raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      sk.root.remove();
    };
  }, [reduced]);
  return (
    <svg className="sm-rider" width="100%" height="140" aria-hidden>
      <g ref={g} />
    </svg>
  );
}

export function StoryMobile() {
  const [flip, setFlip] = useState<number | null>(null);
  return (
    <section className="sm" aria-labelledby="sm-h">
      <header className="sm-head">
        <p className="eyebrow">How it works</p>
        <h2 id="sm-h">One evening, one sentence, one brief.</h2>
      </header>
      <div className="sm-tape" aria-hidden>
        <Rider />
        <p>
          SCOUT · RECEIPT ····· 9:40 PM ✶ SEARCH 1 · AD LIBRARY ····· 3 RIVAL ADS ✶ SEARCH 2 · REDDIT ····· 2 BUYER POSTS ✶ ₹1,299 VERIFIED ✶ EVERY LINE SOURCED ✶
        </p>
      </div>
      <ol className="sm-list">
        {CH.map(([t, line], i) => (
          <li key={t} className="sm-ch">
            <h3>
              <span className="num">{i + 1}</span> {t}
            </h3>
            <p>{line}</p>
            <div className="sm-vis">
              {i === 0 && (
                <div className="sm-phone">
                  <AdPhone captured />
                </div>
              )}
              {i === 1 && (
                <div className="w-bubble on sm-bubble">
                  <span className="w-wave">
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <p lang="hi-Latn">Yeh opening interesting hai. Find similar block-print kurta ads and check what buyers complain about.</p>
                </div>
              )}
              {i === 2 && (
                <ul className="sm-cards">
                  {CARDS.map(([k, title, meta, src], j) => (
                    <li key={title}>
                      <button
                        type="button"
                        className={`sm-card ${flip === j ? "is-flipped" : ""} k-${k === "Comparable ad" ? "ad" : k === "Inferred" ? "pat" : "post"}`}
                        onClick={() => {
                          setFlip(flip === j ? null : j);
                          play("tick");
                        }}
                      >
                        <small>{flip === j ? "Receipt" : k}</small>
                        <b>{flip === j ? src : title}</b>
                        <span>{flip === j ? "Illustration · invented example" : meta}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {i === 3 && (
                <div className="w-chip on sm-chip">
                  <b>Revision 2</b>
                  <span>“Actually, only under ₹1,500. Keep the customer research.”</span>
                  <ul>
                    <li className="k">Customer research retained</li>
                    <li className="r">Ads refreshed for price</li>
                    <li className="o">2 ads set aside, still in history</li>
                  </ul>
                </div>
              )}
              {i === 4 && (
                <div className="w-brief on sm-brief">
                  <small>Creative brief · revision 2</small>
                  <h4>Block-print kurta ads, under ₹1,500</h4>
                  <p>
                    Buyers doubt it's real hand block more often than ads prove it <sup>1–3</sup>.
                  </p>
                  <p className="w-hyp">Test: show the block hitting the cloth in the first 3 seconds.</p>
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="sm-note">Illustration. Brands and posts are invented.</p>
    </section>
  );
}
