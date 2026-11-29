# Review checklist (humans and the automated reviewer)

Block the PR ("changes needed") for any of these:
1. **Honesty:** fabricated evidence, URLs, prices, numbers, benchmark results or provider capabilities; replay data presented as live; a UI number not backed by code or tests.
2. **State safety:** anything that mutates a committed revision, publishes results for a closed run, or bypasses Rewind to write state.
3. **Security:** secrets in code or fixtures; retrieved content reaching a tool-calling model; cross-project data access; external writes without an explicit user action.
4. **Contracts:** shape changes outside `packages/contracts`, or without a `CONTRACTS_VERSION` bump.
5. **Process:** `plan.md` not updated (item status + run-log entry, including what was *not* verified).

Comment ("ready after nits") on:
- **Lean code:** new dependencies without a reason, dead code, duplicated helpers, abstractions with one caller.
- **Design system:** colours without a meaning in docs/design-system.md, motion that isn't a pure function of time or a spring, missing reduced-motion path, all-caps labels, arrows on buttons.
- **Tests:** behaviour changes without a test; UI changes without 1440/390 px screenshots in the PR.
- **Copy:** sentence case, active verbs, errors that say what to do next.
