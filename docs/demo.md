# Live demo script (≈ 3 minutes)

## Setup (10 minutes before)
- [ ] API up: `curl $API/v1/health` shows the expected `mode` (`live` if Treg works, else `replay`).
- [ ] If live: run the journey once to warm the cache; check budget headroom in Treg.
- [ ] Web open at `/app?demo=sunscreen` in a clean profile, zoom 110%.
- [ ] Wispr Flow running; test one dictation into the ask box.
- [ ] Second tab: landing page at the top, ready to replay the hero.
- [ ] Fallback: `SCOUT_MODE=replay` API running on a second port; know how to switch `VITE_SCOUT_API`.

## Script
1. **(0:00) Landing hero.** Let the Thread play once. One line: *"You notice something while scrolling. Scout ties what you say to that exact moment."*
2. **(0:20) Workspace.** Point at the captured context (the sample ad at 0:03). Hold the Wispr key and say:
   > *"Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast."*
   Evidence lands by column. Click one customer post → inspector shows source, provider, retrieval time, live/replay.
3. **(1:10) Change your mind.** Say:
   > *"Actually, focus on products below ₹500, but keep the earlier customer research."*
   Show the "what changed" chips: *Price capped at ₹500 · Comparable ads need refreshing · Customer research retained · Price checks added*, and the stat line (e.g. *2 new searches, 1 reused*). Point to a "Set aside" ad and its note (*₹549 is above your ₹500 cap*).
4. **(2:00) History.** Click Revision 1 → "Bring back revision 1" → Revision 3 appears with no new searches.
5. **(2:30) Make the brief.** Show sources numbered, hypotheses labelled. Download the Obsidian vault.
6. **(2:50) Close:** *"Changing your mind shouldn't mean starting over."*

## If something breaks
| Symptom | Say | Do |
|---|---|---|
| A column says "Couldn't finish" | "One source timed out; the rest is intact. That's on purpose." | continue |
| Everything slow | | switch to the replay API; the badge will say Replay |
| Wispr doesn't type | | type the sentence; dictation is just the input method |
| Docs export fails | "It falls back to Markdown, so you never lose the brief." | show Markdown |

Never describe replay results as live.
