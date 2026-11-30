# Reel playbook: what makes short videos and launches travel, and how Scout uses it

Researched 30 Nov 2026. Sources at the end. Numbers are as reported by those sources, not measured by us.

## What the research says

**The first frame decides.** Every source agrees the decision to keep watching happens in the first one to three seconds. One 2026 analysis reports that the number of viewers still watching at second three predicts most of a video's final views. Platform benchmark write-ups put the swipe decision inside the first two seconds for most viewers, and say a clip that loses half its audience by second three rarely gets wider distribution.

**What a hook does in those seconds.** The patterns that recur: start mid-action (the pan already on screen, the block already hitting the cloth), say "you" not "I", lead with the payoff or a concrete number, or voice a doubt the viewer already has. A former Meta analyst's breakdown: second 0–1 is the visual hook, 1–2 the problem, 2–3 the promise.

**Pace.** Stillness loses people. One fake-startup launch that reached about 700K views cut every 3.8 seconds on average.

**Launches on X.** The most-viewed launch of 2026 showed an AI agent doing a task end to end without cuts. Wispr Flow's Android launch turned accuracy into a challenge (a Porsche for anyone who could make it fail) and passed 3.7M views; a write-up of the launch agencies notes Wispr sells the feeling, not the feature list. A 30-second demo beats a 90-second one when the product does one thing. Raw results on screen travel further than polish. Founders also warn that a viral video without a product people want brings views and no users.

## How Scout applies it

| Finding | In Scout (`packages/creative/src/reel-plan.ts`) |
| --- | --- |
| First frame decides | `pickHook` chooses the opening from what the storyboard can prove: a customer's doubt, quoted (doubt hook); a verified ₹ price (price hook); the proof moment (result-first); otherwise POV mid-action. The overlay is at most 7 words, and any fact on it comes from a verified claim. |
| Hook ≤ 3 s | `planCuts` ends the hook on the first bar line, no later than 3 s unless the voice-over needs longer. |
| Pace and energy | Cuts snap to the beat of the music bed (a bar line when one is within half a beat); the proof shot opens on the drop. No line of voice-over is ever cut short. |
| Music that fits the cut | `musicBrief` writes the track's structure as timestamps (hook, build, drop, tag) at a set BPM, instrumental only, with the voice band left open. Lyria 3 Clip makes it; the beat grid is known before the audio exists, and `detectBeats` can measure any other track. |
| Motion, not a slideshow | `shotPrompt` turns each shot into camera language for Gemini Omni Flash (the hook already moving in frame one), image-to-video from the approved still, no invented text or logos. Up to `SCOUT_REEL_MOTION_SHOTS` shots move, hook first, then proof. |
| Sound off | Captions are burned in; the hook overlay reads without audio. |
| Short wins | 30 s by default (one Lyria clip, 13 bars at 104 BPM), never over 44. |
| Product over polish | Every factual line traces to a review or post; the reel is a consequence of research, not a substitute for it. |

### Switching it on

```
GEMINI_API_KEY=…
SCOUT_REEL_MUSIC=on            # Lyria 3 Clip bed, beat-synced cuts, ducking under the voice
SCOUT_REEL_MOTION_SHOTS=2      # animate the hook and the proof with gemini-omni-1.1-flash
```

Both are best effort: if a call fails or the key has no credit, the reel still renders from stills and voice. Not yet run against a funded key; the request shapes follow Google's docs as of 30 Nov 2026. Note that the Veo 3.1 preview models were shut down in the Gemini API on 22 Oct 2026, which is why motion uses Omni Flash.

## The demo video (≤ 3 min, for the Round 2 submission)

The use case that has to land: **a seller in Jaipur goes from noticing a rival's reel at 9:40 pm to a sourced brief and a beat-cut reel by morning, by talking in Hinglish.** Everything on screen is real product, recorded in one take where possible (the agent-doing-the-task format).

| Time | On screen | Said |
| --- | --- | --- |
| 0:00–0:03 | Cold open mid-action: a phone, a rival's block-print reel, a hand holding the Wispr key. Overlay: *“Was it even hand block?”* | (the customer quote, in her voice) |
| 0:03–0:10 | She speaks, Hinglish; the transcript types itself; the capture chip freezes the ad at 0:03 | "Yeh opening interesting hai. Find similar ads and check what buyers complain about." |
| 0:10–0:40 | Scout searches: cards arrive in three columns with receipts. Flip one card to its source | "Every card shows where it came from." |
| 0:40–1:05 | Next morning: "Sirf ₹1,500 ke neeche. Customer research rakhna." Two ads set aside, one new search, the rest kept | "Only what changed runs again." |
| 1:05–1:30 | Make the brief; open a citation; send to Google Docs | |
| 1:30–2:20 | Storyboard from the brief and the business profile; approve; render. The reel plays full screen: hook on the doubt, cuts on the beat, proof on the drop, captions in Hindi | (the reel's own sound) |
| 2:20–2:45 | The live numbers board on the landing page: searches made, searches skipped by reuse, spend | "Two searches instead of three. Going back costs nothing." |
| 2:45–3:00 | Team, repo, one-command Docker start | "Built for Bharat. Open source." |

Cut every 3–4 s in the first 30 s; no title card before second 3; captions on throughout.

## Sources

- [Hook engineering: the first 3 seconds (dev.to, 2026)](https://dev.to/bulkdl/hook-engineering-the-science-of-the-first-3-seconds-in-short-form-video-2026-2jp9)
- [Hooks that hold: first 3 seconds of a faceless Short (ShortsFast, 2026)](https://shortsfast.com/blog/faceless-shorts-hooks-retention-2026/)
- [Why most short-form videos die in the first 3 seconds (Ashwin Aravind)](https://ashwin-aravind.pages.dev/blog/2025-02-14-why-most-short-form-videos-die-in-first-3-seconds)
- [Hook Confessions: rewrites and their retention](https://t.me/s/HookConfessions)
- [Our fake company went viral on X (Arthur Zargaryan, 2026)](https://youmind.com/landing/x-viral-articles/fake-startup-viral-marketing-playbook)
- [15 product launch video examples that worked (Flowjam, 2026)](https://www.flowjam.com/blog/product-launch-video-examples-2026)
- [The science behind every viral launch video on X (Atomik Growth, 2026)](https://atomikgrowth.com/blog/the-science-behind-every-viral-launch-video-on-x)
- [LaunchVideo.com and major tech launches on X (The Silicon Review, 2026)](https://thesiliconreview.com/2026/10/launchvideocom-agency-behind-major-tech-launches-on-x)
- [How AI demo clips go viral (Lumina Clippers)](https://luminaclippers.com/blog/ai-demo-clips-go-viral)
- [How to do a viral launch on X (Fatima Rizwan, 2026)](https://youmind.com/uk-UA/landing/x-viral-articles/viral-x-launch-strategy)
- [Gemini API: music generation (Lyria 3)](https://ai.google.dev/gemini-api/docs/music-generation)
- [Gemini API: video (Veo 3.1 shutdown notice)](https://ai.google.dev/gemini-api/docs/video) and [Gemini Omni](https://ai.google.dev/gemini-api/docs/omni)
