# Finale checks · 12 December

## FN-10 · Reliability · integration checkpoint

Earlier PR states below are historical. Through 03aba93, #248, #249, #251, #278, #280, #281 and #282 merged. Both health endpoints last reported a6976af, Cloud live and Gilt replay. Pending #283 and #285 tested together locally with #282 on top of a6976af. Build, web typecheck and 135 focused tests passed. Five hero and correction scripts plus signed-in fixtures and HTTP typed replay passed at 390 and 1440. Synthetic stop to track release took 98 and 84 ms including browser overhead, one sample each. No live microphone, paid provider, real login or end-to-end latency claim.

Typed replay originally stopped at missing Playwright Chromium. scripts/e2e-typed-lookup.py now honors CHROME_PATH like e2e-vercel.py. Both widths passed with installed Chromium and contract 0.24.0, retaining all cost guards. Implementation 00b1377 · [PR #286](https://github.com/charan-rathore/scout/pull/286). After #284 renamed the workspace mic, both smoke jobs failed on the original accessible name. Tested again locally with [#288](https://github.com/charan-rathore/scout/pull/288) restoring that name and #287 present. Both browser suites passed at both widths. Next check the landing below the fold.

Both aliases served index-BtU4s6Ce.js, reproduced by building 1998259 (canonical and deploy fork HEAD). Cloud health returned live. This identifies frontend parity only. PR #247 owns matching and live-check. No production writes.

## FN-07 · Memory and reliability

CI 48999237233 matched 900 in an event UUID after the actual price was removed. In apps/api/test/user-memory.test.ts exclude generated record IDs and timestamps, keep all content and rendered pages, assert a successful response and prove the price exists before deletion. 9 of 9 memory tests passed. No runtime change. Implementation 1d64e9b · [review](https://github.com/charan-rathore/scout/pull/282). Next verify CI.
## FN-01 · Reliability and voice fit

HeroAsk sent one or two characters through the empty-field voice branch. Enter on RK cleared it and requested speech at both widths. Keep the input, focus and show a linked area hint. See scripts/hero-check.mjs and finale/{live,fix}*short.png. Chromium with mocked 503s passed 4/4 (RK and श, 390×844 and 1440×900), zero non-health requests. Typecheck and taste ratchet passed. Parallel Vitest hit database timeouts. No live audio tested. Next isolate the tappable example.

Implementation [de1ec23](https://github.com/charan-rathore/scout/commit/de1ec23) · [PR #248](https://github.com/charan-rathore/scout/pull/248) · open, undeployed.

## FN-02 · UX and adoption

Center taps at both widths triggered a Haldiram’s lookup under a rotating overlay. HeroAsk, hero-talk, WeeklyMove and hero-ask.css now separate search, example and speech. The field accepts pasted links. See finale/{before,after}*home.png. Playwright hero-check verified 2/2 center taps focus, no requests beyond health, no overflow and four short-name cases. 31 landing tests passed. Taste ratchet clean. Copy comparison was visual only. Next fix outage speech.

Implementation 087812b6b84a82e03c180592ca049c0200cb66c3 · [review](https://github.com/charan-rathore/scout/pull/249) · stacked on #248, undeployed.

## FN-09 · Location reliability and privacy

Same-cell requests inherited the first caller’s coordinates. The street API now caches a rounded center and ranks results for each caller. HerePicker and HeroAsk reject fixes broader than the search radius, preserve typed input and name the listing source. A simulated 2100 m fix triggered two requests before and zero after. 18 tests and six browser cases passed. See finale/{before,after}390location.png. No physical GPS tested. Implementation 4a77418f60c23d14be4eff9ddfa1c66b15fc5892 · [review](https://github.com/charan-rathore/scout/pull/285). Next verify integrated changes.
## FN-03 · Voice fit and reliability

WeeklyMove ran speech inside a state updater and scrolled below failures. A mocked 503 requested speech twice per typed lookup in React development and offered irrelevant location help. Only validation failures now count. Focus the error, clear queued speech and use the current turn language in HeroAsk. The first synthetic English turn exposed “is” misclassified as Hinglish in hero-talk. Corrected and retested.

See finale/{before,after}*outage.png. Typed speech calls 4 → 0 across two widths. scripts/hero-voice-check.mjs passed typed, Hindi, Hinglish and English on mobile, one lookup each. 41 landing and privacy tests passed after replacing a numeric help URL in #249. Web typecheck and taste ratchet passed. No real recognition, latency or playback measured. Next check cancellation.

Implementation f3700b6ad64f4f687ce4b27e6a6b5506aff55d08 · [review](https://github.com/charan-rathore/scout/pull/251) · stacked on #249, undeployed.

## FN-04 · Reliability and truthful progress

Rechecked after team merges. Both hosts reported 0b7fab1, Cloud live and Gilt ephemeral replay. FN-01 through FN-03 landed with later changes including restoration of the bird button and local suggestions. The interrupted earlier suite reported 17 failures, 4 skipped and 4 errors across a six-hour clock jump. No green full-suite claim.

WeeklyMove lacked cancellation on edit, and a delayed owner answer could replace another shop. Abort both, reconnect and queued speech. Journey and ScoutThinking no longer claim “Found” before matching. A second desktop top offset in street-live.css covered mobile progress. See finale/{current,updated}*slow.png with map requests blocked. Both widths previously held obsolete work. Both now allow a fresh search and pass late-response, cancel, focus, mobile overlap and short input checks. Four synthetic voice cases, 79 targeted Vitest tests, web typecheck and build passed. No claim of stopping shared server work. Next test negative product corrections.

Implementation bb7ae0212e4d7d9bd1bac8f817bee28a4d4fbbab · [review](https://github.com/charan-rathore/scout/pull/278) · undeployed.

## FN-05 · Build depth, voice fit and execution

Replay suggested “Do not promote cake” as the product and asserted demand. Shared onboarding/owner-answer rules now accept an explicit replacement and ask again on unsupported input. MoveCard and WeeklyMove apply changes locally, label the source, preserve the original proof and offer undo and a WhatsApp draft. No new server request or owner text in the public cache. See finale/{orig,changed}*replay.png. 43 Vitest tests passed plus scripts/owner-correction-check.mjs at both widths, one search total per journey. Synthetic transcripts, no provider audio. Product-only grammar. Session-local edits do not transfer to signed-in reels. Next check acquisition copy.

Implementation 6b362021c121b3b37fba2dd98081d1e64c578ccc · [review](https://github.com/charan-rathore/scout/pull/280) · stacked on #278, undeployed.

## FN-06 · UX, acquisition and market fit

FN-04 merged at 7d1a0b9. Production last observed on 0b7fab1. The restored rotating button again intercepted taps. HeroAsk now separates a stable local example from the field and keeps the bird. WeeklyMove and Landing connect discovery to the shop’s next offer. Two family accounts and Indian retail reporting underpin the new comparison. See finale/{canonical,refined}*{top,story}.png. Width matched viewport at 320, 390, 768 and 1440. Center click, slow lookup, 4 synthetic voice journeys, 68 targeted tests, web typecheck, build and taste ratchet passed. Cloud screenshots vs local with APIs intercepted. No owner preference study. Next isolate a random UUID match in memory CI.

Implementation fc10d58f43922dd04d9bed03f46ed6064c39512d · [review](https://github.com/charan-rathore/scout/pull/281) · undeployed.

## FN-08 · Voice fit and live reliability

HeroAsk said “Listening…” while permission was unresolved. Use actual recorder status, distinguish transcription and feed the existing Bird the measured audio level. Typing and Escape cancel. See finale/{before,after}390permission.png. scripts/hero-mic-check.mjs uses synthetic Web Audio and intercepted APIs. Tested denial, retry, level motion, reduced motion and late grant after typing. Stop to track release including automation was 70 ms by click and 71 ms by Escape in one run. 76 targeted tests and four simulated language/error journeys passed. No acoustic or network latency claim. Next check integrated CI.

Implementation e124631d45a0a3a5bf171382b8c4b839d94ad84e · [review](https://github.com/charan-rathore/scout/pull/283) · stacked on #281, undeployed.

## FN-11 · UX and voice fit · 25185f1

The hero drawing faded after one viewport. The phone cases filled 2382px on a 390px phone and the moving questions hid focused choices. MarketLane, Landing, Sections and landing styles now carry an original decorative street to the folds, use indigo and rani emphasis, keep all three examples on desktop and let owners pick one on mobile. Replaced unsupported performance figures with fictional decisions. No maps calls or claims of live evidence. Team merged #283 and #285 before this patch.

At 390px the default section now measures 940px. Desktop went from 1075 to 796px. See finale/fn11{before,final}{phone,samples,end}{390,1440}.png. Local Chromium, APIs stubbed. scripts/landing-lane-check.mjs passed all five widths after catching a clipped Hindi link and receipt overflow. 75 tests including privacy, web typecheck, build and taste ratchet passed. No conversion claim. Next verify real devices and signed-in continuation.

### Competitor evidence, 12 December

- [Munshi](https://github.com/Navneshwar/Munshi/tree/21cac3538e3a25d42ece8bf7dec24d17a135a680) had a December 12 commit. Its [public loading view](https://munshi-web.onrender.com) paired an unavailable bolt with a proposed reminder. Pair each Scout question with a concrete shot and a constraint.
- [Bol-Khata](https://github.com/sahilgupta145sg-coder/bol-khata/tree/6d42ca246b0148d7c84e07acf30576e25a2f12c0) had a December 12 commit. Its [public shell](https://bol-khata-olq8.onrender.com) showed three short Hindi choices. Keep the mobile selector to three labelled shops.
- [Kirana Khata](https://github.com/RuthiKode/kirana-khata/tree/e3329c9afb2e9109a853f7bef4fd35a92e3cc045) last changed December 10. Its [public home](https://kirana-khata-eta.vercel.app) paired speaking with typing. Allow touch and keyboard browsing without a microphone. These are first-screen observations only.

[PR #287](https://github.com/charan-rathore/scout/pull/287) · Both smoke jobs failed on the workspace mic label after #284. Both suites passed locally alongside the team’s [#288](https://github.com/charan-rathore/scout/pull/288) fix and [#286](https://github.com/charan-rathore/scout/pull/286). Vercel reported a 24-hour deployment rate limit on 37f4ef1. At this check main was ad420bc and both health endpoints and the deploy fork reported a6976af. No production changes made.

## FN-12 · Reliable discovery and Maps feedback · 1fcfb4b

A pasted URL returned no map frame at 390 and 1440 and the workspace blank lookup ran an example. HeroAsk now focuses on empty input, offers explicit examples and retains the picked GPS query for retry. LiveMap draws the search until resolution. ScoutThinking enlarges the bird. 76 tests, typecheck, build, taste, typed HTTP replay, six GPS fixtures, four synthetic speech cases, mic, cancellation and shop-suggestions-check passed. See finale/sc12{before,after}{map,search}*.png. Live paid lookup awaiting a cap. Next test voice Rewind.

Show the match only after resolution. Keep example taps stable. Do not request GPS on entry or cover the Google attribution with results.
 · [PR #292](https://github.com/charan-rathore/scout/pull/292)

## FN-13 · Voice Rewind and execution safety · ddb5d3f

Spoken version words and Hindi plan targets failed 10 of 14 new cases. Compiler rules now bind explicit numbered versions, original or parent and clarify mixed commands before export. All 14 passed after, 199 compiler, API and Rewind tests passed including PGlite. API replay restored prior scope with evidence, zero run tasks and no duplicate revision after retry. Transcript fixtures only. Physical mic separately opened in Brave in 975 ms at 48 kHz with signal, one local sample, no recording. Chromium shell reported NotSupportedError. Next polish the example interaction.

Only interpret spoken numbers inside a complete version command. Restore against the stored parent for previous, never revision minus one. Reject mixed rewind and export requests.
 · [PR #293](https://github.com/charan-rathore/scout/pull/293)

## FN-14 · Street, navigation and Rewind interaction · 5f23b08

Desktop section tracking used width-relative observer margins and the mobile nav hid all sections. Corrected observer dimensions, added a keyboard menu, restyled the three case receipts, continued the street with a scroll-linked trail and a temporary area label from explicit GPS. The comparison switches between a price cap and the original strategy. Verified the 2 of 3 plan and no rerun at restore against apps/api/test/api.test.ts. 56 tests, five responsive widths, six GPS fixtures, web typecheck, build and taste ratchet passed. Static fallback for reduced motion. See finale/sc14 screenshots. Next check signed-in session.

The [Sequoia navigation](https://sequoiacap.com/) uses direct destination labels. Expose the shop search as a section and keep evidence beside the comparison. This example illustrates the replay test, not a claim about every shop.

[PR #295](https://github.com/charan-rathore/scout/pull/295) · 213f15f fixes the 20-second idle guide returning a reader to the hero. See finale/sc14beforeIdle390.png and sc14rewind390.png. Both widths passed scripts/landing-idle-check.mjs at 21 seconds. Main included #292 and #293 at 8ed6ecf while both deployment health endpoints still reported a6976af.
