# CLAUDE.md

Follow [AGENTS.md](AGENTS.md) for Scout's shared guidance.

- Start each session by reading `docs/plan.md` §1, §8 and the latest run-log entries. End each session by updating them.
- Commit and push each small, verified increment on your branch; don't batch a day of work into one commit.
- When you review UI, take screenshots (Playwright with the system Chrome works: `executable_path="/usr/bin/google-chrome"`) at 1440 px and 390 px and look at them before claiming a visual change is done.
- If a provider call can't be verified (no key, blocked host), say so in the run log and keep replay labelled. Don't route around blocks.
- Use the commit attribution your harness specifies; never commit as another person without their say-so.
- Before building or changing UI, read `docs/design/DESIGN.md`. The taste hooks in `.claude/settings.json` load its rules when a prompt is about UI and lint every edited stylesheet or component against `HEAD` (`node scripts/taste-lint.mjs --ratchet HEAD <files>`); fix what they report or mark it `taste-allow <rule>: <reason>`.
For UI reviews, inspect screenshots at 1440 px and 390 px. Use the commit attribution assigned by your harness.
