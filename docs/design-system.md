# Scout design system

Scout should feel like a calm research desk that keeps up with your thinking, not a dashboard and not a chatbot.

## Principles
1. **One memorable thing per screen.** On the landing page it's the Thread; in the workspace it's the moment your evidence lands. Everything else is quiet.
2. **Colour carries meaning, never decoration.** If you can't say what a colour means, don't use it.
3. **Motion answers a person or explains a change.** Entrances ease out; nothing eases in. UI transitions stay under 300 ms. The one long, orchestrated sequence is the hero.
4. **Honest labels.** Replay vs live, observation vs anecdote vs inference vs hypothesis, retained vs new vs set aside. Every one is visible.
5. **Write like a person.** Sentence case, plain verbs, no all-caps labels, no arrows on buttons, errors say what to do next.

## Tokens (`apps/web/src/styles/tokens.css`)

| Token | Hex | Means |
|---|---|---|
| `--paper` | `#F6F5EE` | page |
| `--ink` | `#1F2421` | text (charcoal) |
| `--forest` / `--forest-2` | `#1E4D3A` / `#2F6B52` | Scout acting, observations, the active thread, primary action |
| `--haldi` | `#E3A92B` | **the moment you noticed**: capture pin, playhead, "new" |
| `--indigo` | `#3C5A86` | what customers said |
| `--ochre` | `#9A6B12` | what Scout inferred |
| `--plum` | `#76506A` | hypotheses, and things set aside in this revision |

Type: **Bricolage Grotesque** (display, optical sizes, tight tracking), **Geist** (UI and body), **Mukta** (Devanagari fallback). Scale 1.25 from 16 px. Numbers use tabular figures.

Radii follow hierarchy: surface 22 · card 14 · control 10 · chip pill.

## The Thread (landing hero)
A 13-second scripted sequence, rendered as a pure function of time `t` so it can be replayed, scrubbed, and shown at its final frame under `prefers-reduced-motion`.
- The reel plays a CSS-drawn ad for an invented brand; at 4.1 s the playhead freezes and a haldi pin drops (analytic damped spring, ζ≈0.55).
- The thread is pulled out of the playhead and runs along the unplayed timeline before S-curving into the evidence. It is drawn at constant speed using an **arc-length table** (Bézier `t` is not distance).
- Each card appears exactly when the drawing tip passes its anchor: `t = t0 + (t1 − t0) · easeOutCubic⁻¹(s / L)`.
- Revision 2: the first thread dims to a dashed history line, a second strand draws, over-budget ads fall to a "set aside" shelf (spring, ζ≈0.82), retained cards re-tether to the new strand.
- The dictation waveform is a speech-like envelope (syllable rate ~4–6 Hz × phrase swell × word gaps) from 1-D value noise.

Math lives in `apps/web/src/lib/motion.ts` with no DOM dependencies.

## Workspace layout
```
┌ top bar: mark · investigation title · mode badge · Obsidian · Make the brief ┐
├ rail: new · list · history (revision thread) ┬ desk ───────────────┬ inspector ┤
│                                              │ captured context    │ evidence  │
│                                              │ ask (Wispr field)   │ details / │
│                                              │ what changed        │ brief     │
│                                              │ insights            │           │
│                                              │ board: ads · customers · prices │
└──────────────────────────────────────────────┴─────────────────────┴───────────┘
```
On narrow screens the rail stacks on top and the inspector becomes a bottom sheet.

## Components and states
- **Evidence card:** claim stripe colour, kind label, applicability badge (New, Retained, Kept as you asked, Needs a check, Set aside), title, two-line snippet, price, platform, source host, optional note explaining *why* (e.g. "₹549 is above your ₹500 cap").
- **Column state:** Searching (skeletons), Searched, Refreshed, Reused, Added, Couldn't finish (with reason; other columns unaffected).
- **Clarification:** a plum banner with the question and tappable options.
- **Viewing an old revision:** haldi banner, "Bring back revision n" and "Back to current".

## References studied
Granola (warm, human, editorial), Linear ("don't compete for attention you haven't earned"; restrained motion), Emil Kowalski's *Great Animations* (fast, purposeful, interruptible; UI motion < 300 ms), Freya Holmér on splines and arc length, Kaam Ki Baat and Voice Memory (our own earlier work). Taken as principles, not copied.

## Checklist for any UI change
- [ ] Screenshot at 1440 and 390 px; look at it.
- [ ] Keyboard: visible focus, logical order, Escape closes the inspector (todo WEB-05).
- [ ] Reduced motion: final state, no loops.
- [ ] Every new colour has a meaning in the table above.
- [ ] Copy: sentence case, active verbs, no filler.
