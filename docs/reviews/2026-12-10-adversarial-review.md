# Adversarial review: repo and product, 10 Dec 2026

Reviewer: Claude, at the owner's request ("as hard as you can"). Base: `main` at `5aa1807`. Method: read the code and docs, ran `pnpm lint`, `pnpm typecheck` and `pnpm test` (all pass, 926 tests), built the Vercel output and screenshotted every page at 1440 and 390 px in replay mode, and compared with the owner's screenshots of the live site. The live site itself could not be opened from the review machine (network blocked), so live-only behaviour is taken from the owner's screenshots.

**Verdict.** The engineering underneath is strong: typed contracts, Rewind invariants on real Postgres, replay labelling, honest run logs. What is weak is focus. Scout is four products wearing one logo, the first five minutes contradict the landing promise, and the repo's documentation has grown faster than anyone can read it. None of the problems below is a bug in isolation; together they make the product feel unfinished.

Severity: **P0** hurts the finale demo or a first-time user. **P1** costs trust or speed every week. **P2** is cleanup.

## A. Product and first-run experience

| # | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| A1 | P0 | **Google's sign-in screen names a random Supabase host.** It says "to continue to pnwmhscsgorqpvpmqgfs.supabase.co". To a shop owner this looks like phishing. | Owner screenshot; `apps/api/src/account-routes.ts` sends `/v1/auth/google` to Supabase's `/auth/v1/authorize`, so Google's `redirect_uri` is on supabase.co | Run Google OAuth from Scout's own origin and exchange the Google ID token with Supabase (`grant_type=id_token`). Google then shows Scout's app name or `scout-cloud.vercel.app`. Workstream 1 |
| A2 | P0 | **A new sign-in drops straight into an old draft ("Ajanta Sweets & Bakes")** with no "is this your shop?" and no way to start fresh except a menu. | Owner screenshot; `selectWorkspace()` falls back to `workspaces[0]`, and `Accounts.list` orders by `created_at`, so the oldest workspace wins; an unconfirmed profile then forces `/app/onboarding` | Open the most recently used workspace, and on the setup page show whose shop this is with a plain "Not your shop? Start with yours" link |
| A3 | P0 | **The landing promise and the app disagree.** Hero: "what to promote this week, for your own shop". First app screen: "What caught your attention?" with sunscreen-ad samples. The demo below the hero is a block-print seller researching rival ads. | Screenshots `landing`, `app` | Pick one promise for the finale (the weekly move for one shop) and make every first screen serve it. Move ad research behind it |
| A4 | P0 | **Scout isn't there after sign-up.** Space-to-talk exists only inside the Research workspace (`createSpaceShortcut` in `Workspace.tsx`), not on onboarding, where the owner meets Scout first. There are also two near-identical shortcut modules (`lib/double-space.ts`, `lib/space-shortcut.ts`). | grep | One shared hotkey, mounted in the app shell, so hold Space or double-tap Space works on every app page from the first screen |
| A5 | P1 | **Hero copy reads half-translated.** "Iss hafte kya promote karein?" uses the English loanword "promote" and the formal "karein", then switches to a grey English line "Ask about your own shop." Two languages, two registers, no verb a shopkeeper would use. | `Landing.tsx` | Rewrite (workstream 2); proposal in the fixes PR |
| A6 | P1 | **The landing page is ~15,600 px tall with ~14 sections**, including a pinned scroll story and a separate "Selling to other businesses?" pitch. A visitor meets four audiences (shop, marketer, agency, B2B seller) before the footer. | full-page screenshot | Cut to hero → one proof → how it works → who built it → sign-up. Move the rest to `/how` |
| A7 | P1 | **Five tabs in the app header** (Research, Storyboard (locked), Business profile, Business calls, Price & stock offer). On 390 px they wrap to two lines. A shop owner doesn't think in tabs. | `app-m` screenshot | Owner view: one voice surface plus the profile; marketer tools behind a role switch |
| A8 | P1 | **Business calls (B2B outreach) has no clear user.** It calls other businesses on the owner's behalf; it isn't part of the "weekly move for one shop" story and needs consent, time-window and simulation caveats on screen. | `Outreach.tsx`, landing section | Hide it from shop accounts for the finale; decide keep or cut in direction.md (workstream 7) |
| A9 | P1 | **Onboarding asks for too much at once:** a "Draft profile" pill that looks like a button, a primary "Confirm and continue to research" above a profile nobody has checked, a consent checkbox gating "Talk to Scout", and a "Call my phone instead" disclosure. | Owner screenshot | One question at a time; Scout reads the profile aloud and asks "sahi hai?"; one button per view, which `.taste.json` already enforces elsewhere |
| A10 | P2 | Disabled "Investigate" button is grey on grey and reads as broken; the replay pill sits next to the main call to action. | `app-d` screenshot | Keep it enabled and explain on press, or show the hint text instead |

## B. Code

| # | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| B1 | P1 | **CSS by layering, not by design.** 9,375 lines of CSS; `landing.css` alone is 4,542 lines, then `landing-v4.css` and `landing-v5.css` override it; 72 `!important`; comments say `profile.css` and `outreach.css` "undo" `workflow.css` and `feel.css`. Each redesign added a file instead of replacing one. | `apps/web/src/styles` | Fold v4/v5 into the base sheets section by section, delete what no page renders (measure with Chrome coverage first), and ratchet `!important` down in `taste-lint` |
| B2 | P1 | **`Workspace.tsx` is 1,714 lines** and owns research, voice, history, export, inspector and the Space shortcut. `AccountGate.tsx` (409) mixes session loading, routing, demo mode, sign-in UI and three setup screens. | `wc -l` | Split by job: `useSession` + route guard, `SignInScreen`, `SetupScreen`; in Workspace pull out voice, history and export |
| B3 | P1 | **Routing by string compare in `main.tsx`** plus duplicated rewrite lists in `apps/web/vercel.json` and the API server. A new page needs edits in three places. | `main.tsx`, `apps/web/vercel.json` | One route table imported by the client and the rewrite generator |
| B4 | P1 | **"Lint" checks only workspace imports.** No ESLint, no Prettier, no EditorConfig; formatting drifts between Claude, Codex and Cursor commits. | `package.json` `lint` script | Add EditorConfig + Prettier config now (no mass reformat before the finale), ESLint with `react-hooks` after |
| B5 | P2 | Dead or duplicate modules: `lib/double-space.ts` vs `lib/space-shortcut.ts`; both `vercel.json` files; `.agents/skills` and `.claude/skills` hold skills in two places. | grep | Delete the unused module; one skills folder with a pointer from the other |
| B6 | P2 | Oldest-first workspace order (`order by m.created_at`) is baked into the SQL; there is no `last_opened_at`. | `apps/api/src/accounts.ts` | Add `last_opened_at` in a migration and order by it |

## C. Repository and documentation

| # | Sev | Finding | Evidence | Fix |
|---|---|---|---|---|
| C1 | P1 | **`plan.md` is 330 KB and 1,875 lines.** Every PR must append to its run log (`pr-hygiene`), so it is also the repo's most conflicted file. No human reads it end to end. | `wc` | Keep §1, §8 and the latest month of run log in `plan.md`; move older run-log entries to `docs/archive/run-log-2026-11.md` (the PR check only needs a new line) |
| C2 | P1 | **38 docs in one flat folder, with six competing plans** (`direction`, `backend-plan`, `finale-plan`, `scout-v2-plan`, `next-tracks`, `handoff`) plus `brief`. `direction.md` already marks half of them "history only", but they sit beside the live ones. | `ls docs` | Group into `docs/product`, `docs/architecture`, `docs/voice`, `docs/operations`, `docs/design`, `docs/research`, `docs/archive`, `docs/assets`; keep `docs/README.md` and `docs/direction.md` where they are |
| C3 | P1 | **Binaries in Git:** a 5 MB pitch deck at the root, `.pptx` and `.pdf` decks, fonts and vendor JS under `docs/diagram`. `.git` is 47 MB. | `du` | Keep the root PDF until judging ends (the submission links to it), then move decks to GitHub Releases; mark vendor folders `linguist-vendored` in `.gitattributes` |
| C4 | P2 | Two eval folders (`evals/`, `agnost-evals/`), `film/` Python scripts at the root, and `scripts/` mixing TS, MJS and Python. | `ls` | `evals/agnost/`, `scripts/film/`; group `scripts/` by job |
| C5 | P2 | No package READMEs; a newcomer can't tell what `@scout/rewind` or `@scout/compiler` does without reading source. | `ls packages/*` | One short README per app and package |
| C6 | P2 | Missing GitHub basics: issue forms for bugs and features, Dependabot, CHANGELOG, Code of Conduct, `.nvmrc`. | `.github` | Add (structure PR) |

## D. What is good and should stay

Typed contracts with a version check in CI; Rewind's invariant tests on both stores; replay data labelled end to end; the one-command keyless Docker run; honest run-log entries that say what wasn't verified; the taste lint and one-button rule. The restructure must keep all of this working.

## Order of fixes

1. Before the 11 Dec freeze: A1, A2, A4 (Space on onboarding), A5, and decide A8. These are the first five minutes of the live demo.
2. Right after the finale: C2, C3, C4, C5, C6 (structure PR, already prepared), then C1.
3. Next sprint: B1, B2, B3, B4 with the design pass (workstream 8).
