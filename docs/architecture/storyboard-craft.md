# Storyboard craft: how Scout writes a reel's script, and checks it

Adapted from the house-style script skill the team uses for Hinglish video ads (hook, body, call to action; one line per shot; a self-check before sending). That skill is written for one product's ads and carries that product's fixed prices and feature list. None of that is copied here. What carries over is the craft, and Scout adds its own rule on top: **a fact goes in only with a quote that is really in the source** (`verifyClaim` in `packages/creative/src/storyboard.ts`).

## Where each part lives

The project skill is [`.claude/skills/scout-storyboards/SKILL.md`](../../.claude/skills/scout-storyboards/SKILL.md). Its rules block is generated from `packages/creative/src/craft.ts`, the one source every generation reads, and `packages/creative/test/skill.test.ts` fails if the two differ (refresh with `UPDATE_SKILL=1`).

| Part | File | What it does |
| --- | --- | --- |
| Shared rules, casting line, pre-generation `direction` | `packages/creative/src/craft.ts` | The craft and the Indian-casting rules, read by the prompt, the image prompt, the video prompt and the skill. |
| The writing rules | `apps/api/src/ai/structured.ts` (`STORYBOARD.system`) | What the model is told: whose idea, story formats, hooks through the reel, one continuous story, spoken Hindi, visuals, grounding. |
| The self-check, as rules | `packages/creative/src/checks.ts` (`checkStoryboard`) | Reports, never rewrites: hook length, pace per shot, total length, call to action last, a question for the viewer and no engagement bait, numbers with no source. |
| The interactive preview | `apps/web/src/app/StoryboardPlayer.tsx` | Plays the shots at their planned length, jumps from a timeline, shows the checks beside the frame they are about. |
| Consistency guard | `apps/api/test/storyboard-prompt.test.ts` | Fails if the prompt and the checker disagree on pace or hook length. |

## What was adapted

- **Whose idea.** What the owner asked for is promoted as asked. With no `idea`, the writer reads the research question (a spoken ad direction arrives there) and, if that describes no ad, invents a concept. The concept is saved as the storyboard's `idea`, so the owner can read it, edit it, or clear the box for a new one.
- **Story shape.** One format per reel (mini-drama, this-or-that, guess-the-reveal, countdown, POV, expectation against reality, one object's journey), then hook, rising tension, a turn, the payoff, a call to action. One person and one detail carry through and the voice-over reads as one story.
- **Hooks all the way.** The first shot's question is answered only near the end, each shot pulls into the next, there is a second hook mid-reel, and the viewer is given something to pick or guess. The call to action asks a real question and never asks for likes, shares or tags, which Instagram demotes.
- **The business's photos.** The writer sees the reference photos (low detail) and builds visuals around what is in them.
- **Hook levers**, one per opening. Copy hooks (gag, talking object, question, choice, guess, friendly warning, something held back, confession, daily annoyance, envy of an unnamed rival, direct address) need no source. Fact hooks (a customer's doubt, a number or price, result first, numbered promise) need their quote.
- **Variety.** Twelve story formats, including talking shop objects, a playful complaint that turns to praise, a detective trail, a warm elder's tip and a rewind. Each request draws three `sparks` (format plus copy hook) at random; the writer sketches one concept from each and builds the best. The fallback writers (OpenRouter, Sarvam) now write storyboards at temperature 0.9 instead of 0; fact extraction stays at 0.
- **Choice for the owner.** Two other openings and two other ideas come with each script. An opening swaps the first shot only, with no model call, until the video is approved. Its picture is the only one made again. An idea writes a new script. Suggestions with a number, an offer, a rival's name, fairness wording or engagement bait are dropped in code.
- **Name the thing.** The trade's own objects and habits, never "quality" or "best service".
- **One line, one shot.** The visual is literal to the words at that moment. Past tense gets a flashback visual. A dull moment is a pause on a plain frame, not slapstick.
- **Pace.** About 2.6 spoken words a second, so a 4 s shot holds about 10 words. The checker warns above 3.2.
- **Spoken Hindi.** Short clauses, everyday shop words, English words people really say.
- **Visual hygiene.** No police or weapons, no real brands, no celebrity lookalikes, no fake search or app screens, no emojis, no text inside the image (words go in `onScreenText`).

## Indian audience and skin tone

Scout's owners and customers are Indian, and the pictures have to look like them. This is enforced at every step, not left to the model's taste:

- **Before generating:** every request carries `direction` (who is in the frame: Indian people as they really look in the shop's city, a natural range of skin tones from wheatish to deep brown, never lightened).
- **In the writing prompt:** the casting rules (real skin and hair, soft fill light so deeper tones keep detail, everyday Indian dress and settings, no caricature of any region, religion or community; for skincare, healthy even-toned skin on every tone).
- **In every picture request:** the Gemini still prompt and the video-clip prompt both include the same casting line, so a still is not left to a neutral Western default.
- **After generating:** the `casting` check flags any shot whose visual, voice-over or on-screen text asks for fair, light or pale skin, whitening or गोरापन (English, Hinglish, Devanagari). `buildStoryboard` sends such a draft back once; anything still flagged is neutralised, and a hook that itself asks for fairness refuses the reel.

Not covered: whether the generated stills really show a range of skin tones. The prompts ask for it; only a person looking at the images can confirm it, and it has not been checked against live image output.

## Keeping the pictures to one story

Each still is drawn on its own, so `creative-images.ts` sends the image model the business's photos plus the reel's first frame and the frame just before (within a 14 MB budget), and tells it to keep the same people, place and light. Gemini only: the Voyager provider takes neither.

Each clip is also generated on its own, so the clip prompt and the prompt writer get the shot's neighbours (`sceneLink` in `reel-plan.ts`): the clip opens a moment after the previous scene ended, with every object in the same state, and ends on the moment that leads into the next one. The opening clip is told never to show the payoff its hook holds back. All clips ask for handheld phone footage at real speed with solid objects (`MOTION_REALISM`) instead of a cinematic grade.

## What was left out on purpose

- The fixed prices, agency-versus-app money contrast, feature list and "download" call to action: Scout never invents a price or an offer (`Never invent a price…` stays in the prompt).
- Formats that need a fixed cast or a second voice (dialogue skit, three-character comparison). The storyboard contract has one voice-over per shot.

## The checks

| Check | Passes when | Why |
| --- | --- | --- |
| hook | first shot is a `hook`, 3 s or less, 8 words or fewer | the decision to keep watching is made in the first seconds ([reel playbook](reel-playbook.md)) |
| length | 15 to 30 s (over 44 s the renderer refuses) | short wins; the renderer stretches under 15 |
| flow | at most 6 shots, and every shot after the hook is 4 s or longer | each shot is one generated clip; a 2 to 3 s clip has no room for an action to finish, so the reel plays as fragments |
| pace | no line has more than 3.2 words a second | a line that cannot be said in its shot gets cut or rushed |
| cta | last shot is a `cta` | the viewer is told what to do next |
| brand | the last shot's on-screen text carries the business name (only checked when the name is known) | the reel is an ad for this business; a muted viewer has to know whom to visit. `buildStoryboard` adds the name when the writer left it out |
| engage | a question is asked somewhere, and no shot asks for likes, shares, follows or tags | a question gets answered in the comments; bait gets the reel shown to fewer people |
| numbers | any shot that says a number or price has a claim behind it | an unsourced number is an invented fact until the owner confirms it |

A warning does not block anything; the owner decides. The preview marks the affected shots on the timeline.

## Not verified

The 2026-12-12 rules, sparks, hook options, the photos sent to the writer and the frames sent to the image model are tested with stubbed providers only. No live model has written with these rules, so whether the reels are more creative is not yet shown. Run a live draft and compare before relying on their effect on quality or on how long the writer takes.
