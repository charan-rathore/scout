# CLAUDE.md

Follow [AGENTS.md](../AGENTS.md) for Scout's shared guidance.

- Start each session by reading `docs/plan.md` §1, §8 and the latest run-log entries. End each session by updating them.
- Commit and push each small, verified increment on your branch; don't batch a day of work into one commit.
- When you review UI, take screenshots (Playwright with the system Chrome works: `executable_path="/usr/bin/google-chrome"`) at 1440 px and 390 px and look at them before claiming a visual change is done.
- If a provider call can't be verified (no key, blocked host), say so in the run log and keep replay labelled. Don't route around blocks.
- Use the commit attribution your harness specifies; never commit as another person without their say-so.
- Before building or changing UI, read `docs/design/DESIGN.md`. The taste hooks in `.claude/settings.json` load its rules when a prompt is about UI and lint every edited stylesheet or component against `HEAD` (`node scripts/taste-lint.mjs --ratchet HEAD <files>`); fix what they report or mark it `taste-allow <rule>: <reason>`.
For UI reviews, inspect screenshots at 1440 px and 390 px. Use the commit attribution assigned by your harness.
- **Start every session with the adversarial UI walk.** Run `python3 scripts/ui-audit.py <base> /tmp/audit --lookup "Ajanta Sweets, Civil Lines, Bareilly"` against the live site when this machine can reach it (otherwise against main locally, and say so), and `node scripts/live-check.mjs https://scout-cloud.vercel.app`. It visits every page at 1440 and 390 px and flags controls that are covered, off screen, overlapping or unclickable, plus console errors. Look at its screenshots, fix the real findings first, and note the before/after counts in the run log.
