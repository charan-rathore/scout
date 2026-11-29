# Scout design system (v2: Paper & Ink + The Set)

Two registers. **Paper & Ink** for clarity (hero, proof, receipts, FAQ): near-white, black type, colour only where it carries meaning. **The Set** for story (the camera move, the closing): a rani-pink tabletop with paper props, marigold string and grain. Never more than one loud thing on screen.

## Colour (apps/web/src/styles/tokens.css)
| Token | Hex | Meaning |
|---|---|---|
| `--paper` | `#FAF9F6` | page |
| `--ink` | `#141414` | text, primary action, observations |
| `--haldi` (marigold) | `#FFC233` | **the moment you noticed**: playhead, capture, threads, "new" |
| `--rani` / `--rani-deep` | `#D6195F` / `#A8104A` | the stage; hypotheses and things set aside |
| `--cream` | `#FFF6EA` | type and paper on the stage |
| `--indigo` | `#3C5BD8` | what customers said |
| `--forest` | `#0B7A5C` | retained / reused (small semantic use only) |

## Type
- **Instrument Serif 400**: the voice. Headlines at −0.035 to −0.045em, line-height 0.86–0.95. Italic for a whole second line, never a single accented word.
- **Geist**: interface and body (16 px base, 1.25 scale).
- **Bricolage Grotesque 800**: only on The Set (section labels, captions, the closing). Tracking −0.045em.
- **Mukta**: Devanagari fallback.

## Icons
Our own tiles, never other companies' logos. iOS-style superellipse (|x|⁵ + |y|⁵ = 1) with base gradient, glyph, specular sheen and an inner hairline (`landing/Icons.tsx`). Official brand marks, if ever needed, come from each brand's press kit.

## Motion (apps/web/src/lib/motion.ts)
Every motion is either a **pure function of time/scroll** or a **spring**. Nothing eases in.
| Piece | Technique |
|---|---|
| Story camera | Centripetal Catmull-Rom rail through chapter keyframes; smootherstep (C2) hold-then-glide; SmoothDamp lag (critically damped); log-space zoom; bank ∝ lateral velocity; subject framed right of centre to leave room for the caption |
| Threads | G1-continuous cubic Bézier fans; SVG `pathLength=1` dash reveal |
| Ticker ribbon | Text on a Bézier via SVG `textPath`, animated `startOffset` |
| Prop entrances | A real damped spring sampled into CSS `linear()` (`springEasing`) |
| Hero tiles | Underdamped springs at a fixed 240 Hz substep; pointer magnet; click impulse gives volume-preserving squash and stretch |
| Product window | Scroll-linked rotateX → 0 through SmoothDamp |
| Koi | Follow-the-leader joint chain with distance + bend constraints; Catmull-Rom outline; contact shadow |
| Globe | Orthographic sphere; depth-sorted glyphs foreshortened by normal·z; slerped great-circle arcs lifted by sin(πt); orbit sway around India |
| Odometers | Digit reels rolling on a spring easing |

Reduced motion: every rig snaps to its target, idle loops stop, the page still tells the whole story.

## Copy
Sentence case. Active verbs ("Research it", "Make the brief"). Honest labels everywhere: replay vs live, observation vs customer said vs inferred vs hypothesis. Numbers on the page come from code, tests or the live `/v1/stats` endpoint.

## Checklist for any UI change
- [ ] Screenshots at 1440 and 390 px, looked at.
- [ ] Reduced-motion path works.
- [ ] Every new colour has a meaning in the table above.
- [ ] No number without a source.

## Type, colour and alignment rules (WEB-08, 2026-11-29)

From a side-by-side review against hume.ai and the other references. What we took is discipline, not a look: one light display serif at moderate sizes, one sans for everything else, and a single content edge.

- **Sizes come only from tokens.** `--t-2xs` (12 px) for captions and notes, `--t-xs` (13 px) for labels and chips, then the 1.25 scale. The landing page had eight one-off sizes between 0.68 and 0.88 rem; they are now snapped to tokens. A new size needs a new token and a reason.
- **Tracking tightens with size and only there.** `--track-display` (−0.035 em) for serif display sizes, `--track-head` (−0.02 em) for headings. Body text is never tracked.
- **One content edge.** Every section, rule and the footer starts at `max(gutter, (100% − max) / 2 + gutter)`. Rules sit on the content edge, never on the gutter.
- **Contrast is AA for small text.** `--ink-3` darkened from #8c8a84 (3.3:1) to #6f6d67 (4.9:1). `--ochre` darkened to #8a5f10. Footer text on rani-deep is cream at 88%. Haldi on rani is allowed only at 22 px and up (3.1:1, large text).
- **Numbers are true at rest.** With reduced motion, the odometers show their final value. Without it, a digit column keeps full width until it rolls, so "100" never shows a clipped "C00".
- **Bricolage stays on the Set.** It appears in the camera story and the closing band, which is a deliberate bookend. Everywhere else, display is Instrument Serif.
