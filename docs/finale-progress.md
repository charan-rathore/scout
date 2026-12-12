# Finale checks · 12 December

Both aliases served index-BtU4s6Ce.js, reproduced by building 1998259 (canonical and deploy fork HEAD). Cloud health returned live. This identifies frontend parity only. PR #247 owns matching and live-check. No production writes.

## FN-01 · Reliability and voice fit

HeroAsk sent one or two characters through the empty-field voice branch. Enter on RK cleared it and requested speech at both widths. Keep the input, focus and show a linked area hint. See scripts/hero-check.mjs and finale/{live,fix}*short.png. Chromium with mocked 503s passed 4/4 (RK and श, 390×844 and 1440×900), zero non-health requests. Typecheck and taste ratchet passed. Parallel Vitest hit database timeouts. No live audio tested. Next isolate the tappable example.

Implementation [de1ec23](https://github.com/charan-rathore/scout/commit/de1ec23) · [PR #248](https://github.com/charan-rathore/scout/pull/248) · open, undeployed.

## FN-02 · UX and adoption

Center taps at both widths triggered a Haldiram’s lookup under a rotating overlay. HeroAsk, hero-talk, WeeklyMove and hero-ask.css now separate search, example and speech. The field accepts pasted links. See finale/{before,after}*home.png. Playwright hero-check verified 2/2 center taps focus, no requests beyond health, no overflow and four short-name cases. 31 landing tests passed. Taste ratchet clean. Copy comparison was visual only. Next fix outage speech.

Implementation 087812b6b84a82e03c180592ca049c0200cb66c3 · [review](https://github.com/charan-rathore/scout/pull/249) · stacked on #248, undeployed.

## FN-03 · Voice fit and reliability

WeeklyMove ran speech inside a state updater and scrolled below failures. A mocked 503 requested speech twice per typed lookup in React development and offered irrelevant location help. Only validation failures now count. Focus the error, clear queued speech and use the current turn language in HeroAsk. The first synthetic English turn exposed “is” misclassified as Hinglish in hero-talk. Corrected and retested.

See finale/{before,after}*outage.png. Typed speech calls 4 → 0 across two widths. scripts/hero-voice-check.mjs passed typed, Hindi, Hinglish and English on mobile, one lookup each. 41 landing and privacy tests passed after replacing a numeric help URL in #249. Web typecheck and taste ratchet passed. No real recognition, latency or playback measured. Next check cancellation.

Implementation f3700b6ad64f4f687ce4b27e6a6b5506aff55d08 · [review](https://github.com/charan-rathore/scout/pull/251) · stacked on #249, undeployed.
