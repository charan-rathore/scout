# GitHub for what you said (VGIT)

Scout already versions research like Git: every spoken change is an immutable revision with a parent, a plan diff and a free restore ([Rewind](architecture.md)). This track makes that history **visible and organised the way a repository is**, so a shop owner, their marketer and their agency can all find what was decided, by whom, in whose words, and go back to any of it. The design follows [voice-memory-and-agency.md](voice-memory-and-agency.md) (VMEM) and the earlier [RW-GIT notes](../archive/next-tracks.md#2-rewind-as-github-for-what-you-said-rw-git0105).

## What shipped first (VGIT-01)

A commit without its message is useless, and revisions did not keep the words that made them: the text reached the API and was dropped after compiling. Now every revision stores `said`:

```json
{ "text": "सिर्फ़ ₹500 के अंदर वाले दिखाओ", "lang": "hi-IN", "channel": "phone" }
```

- `channel` is `wispr`, `browser`, `phone`, `keyboard` or `unknown`; the Bolna phone route sets `phone`.
- Button restores have no `said` (nobody spoke), so the history never invents words.
- A replayed request (same idempotency key) returns the original words, never the retry's.
- Stored in `revisions.said` (migration `0010_revision_said.sql`). `SqlStore` adds the column on first use; if the database role cannot, revisions are written without it rather than failing.
- Exposed on `InvestigationView.revisions[].said` (contracts 0.7.0, additive).

## The repository a business gets

One workspace is one repository. Everything Scout makes for it lives in a predictable tree, and every file has a history of spoken commits.

```
ajanta-sweets/                         ← workspace (repo)
├── README.md                          ← the confirmed business profile: who you are, what you sell, how you sound
├── voice/
│   ├── glossary.md                    ← names and words Scout must hear right (kaju katli, Aminabad, Ajanta)
│   └── calls/2026-12-01-onboarding.md ← each Bolna call: transcript, what it changed in the profile
├── research/
│   └── diwali-sunscreen-ads/          ← an investigation
│       ├── brief.md                   ← the brief at the current revision, every line linked to evidence
│       ├── evidence/                  ← one file per source (ad, post, listing), with its receipt
│       └── .history                   ← revisions: the words said, the diff, what was reused
├── storyboards/diwali-reel/           ← shots, each with the claim it proves
├── reels/diwali-reel-v3.mp4           ← renders; a posted reel is a release
└── decisions.md                       ← the decisions in force today, with the sentence that made each one
```

| Git idea | In Scout, by voice | Words that do it (closed list, any language) |
|---|---|---|
| commit | every instruction makes a revision whose message is what you said | (automatic) |
| log | the spoken timeline: newest first, your words as the headline, the diff underneath | "what did we change?" / "kya badla?" |
| diff | what changed between two points: evidence added and set aside, scope fields, shots | "compare with Monday" |
| blame | hover any brief line or shot: "said at 0:42 on the call, by Meera" | "why is this here?" |
| revert / checkout | go back to any revision for free; a new revision, never a rewrite | "undo", "wapas", "pehle wala", "go back to ‘…’" |
| branch | try an angle without touching the main line | "try this for Diwali" / "ek aur version banao" |
| merge | keep research from one branch and shots from another; unchanged tasks are reused | "keep the customer research from that one" |
| tag / release | mark the version you shot or posted; a posted reel is a release | "this is final" / "yahi final hai" |
| issues | open questions Scout could not answer yet (price unknown, needs a check) | "what's pending?" |
| README | the business profile, confirmed by the owner | — |

Rules that keep it honest:
- **No silent reverts.** Anything outside the closed phrase list goes through normal understanding, which must *show* the restore it intends and wait for "haan / yes" (VMEM-02).
- **Superseded is visible, not deleted.** An old decision stays findable, marked as replaced, with a link to what replaced it (memoRABLE's model).
- **Every line has an author and a sentence.** Owner, marketer, agency or Scout itself (when it acts on the app, AGENT-01), and the words that caused it.

## How it looks

- **Repo view** (`/app/repo`): the tree on the left, the selected file on the right, and a slim spoken timeline under it. Each commit shows the quoted words in the owner's script, the channel icon (mic, phone, keyboard), and a diff chip ("₹500 cap · customer research kept · 1 search re-run").
- **Timeline scrubber**: a horizontal graph of revisions (the landing page's revision tape, made real), where branches fork visibly and tags are pins. Tapping any node previews that state; "Go back here" commits a restore.
- **Blame on hover**: in the brief and the storyboard, each line shows "said at 0:42" with the quote.
- **Accessible by default**: big targets, every action also sayable, read-aloud of the last commit in the owner's language (Sarvam Bulbul), and the closed revert words printed on screen so nobody has to guess.

## Backlog

| ID | Item | Status |
|---|---|---|
| VGIT-01 | Keep the exact words (text, language, channel) on every revision; expose in the view | review (this PR) |
| VGIT-02 | Spoken timeline in the workspace: words as headlines, diff chips, "go back here" | todo |
| VGIT-03 | Blame: brief lines and storyboard shots link to the revision and quote that produced them | todo (needs EVD-WHY) |
| VGIT-04 | Branch and merge in the engine (RW-GIT-03), reusing unchanged tasks across branches | todo |
| VGIT-05 | Tags and releases: "this is final" tags a revision; a posted reel becomes a release | todo |
| VGIT-06 | Repo view: workspace tree (README = profile, research, storyboards, reels, calls, decisions.md) | todo |
| VGIT-07 | Profile and storyboard edits become commits too (today only research revisions are versioned) | todo (VMEM-01) |
| VGIT-08 | Export the repo as a real Git repository or Obsidian vault, one commit per spoken change | todo |
