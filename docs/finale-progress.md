# Finale checks · 12 December

Both aliases served index-BtU4s6Ce.js, reproduced by building 1998259 (canonical and deploy fork HEAD). Cloud health returned live. This identifies frontend parity only. PR #247 owns matching and live-check. No production writes.

## FN-01 · Reliability and voice fit

HeroAsk sent one or two characters through the empty-field voice branch. Enter on RK cleared it and requested speech at both widths. Keep the input, focus and show a linked area hint. See scripts/hero-check.mjs and finale/{live,fix}*short.png. Chromium with mocked 503s passed 4/4 (RK and श, 390×844 and 1440×900), zero non-health requests. Typecheck and taste ratchet passed. Parallel Vitest hit database timeouts. No live audio tested. Next isolate the tappable example.
