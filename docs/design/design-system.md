# Scout design system (v2: Paper & Ink + The Set)

> See [DESIGN.md](../../DESIGN.md) for the visual rules and the [web tokens](../../apps/web/src/styles/tokens.css) for the values used in the app. This page covers the visual rules and motion rigs.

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
- **Newsreader** (variable, optical sizes) 500: the voice. Headlines at −0.035em. Italic for a whole second line, never a single accented word.
- **Schibsted Grotesk** (variable): interface and body (16 px base, 1.25 scale).
- **IBM Plex Mono**: receipts, timestamps and counts that are evidence.
- **Tiro Devanagari Hindi**, Mukta fallback: Devanagari.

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
