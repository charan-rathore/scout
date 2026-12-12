# User memory: linked markdown of what the owner said, did and got made (MEM-01)

Owner request, 2026-12-12. Built on the [shop memory](shop-memory.md) facts.

## How it works

```
owner's request, voice line, edit, ad, share ─┐
onboarding call transcript ───────────────────┼─► memory_events (append-only log, per workspace)
outreach test call ───────────────────────────┘            │
                                        read time ▼        │
                  linked markdown pages  ◄── compileMemory ┴── shop facts, business profile
                  short digest           ◄── memoryDigest  ──► storyboard writer
```

No scheduled job. The pages are compiled each time they are read, and that is where the tidying happens: the newest price
for an item replaces the older one (still listed as replaced), and a spoken line that became a request is listed once.

**Pages:** `index` (who you are, what not to show, latest entries), `shop`, `asks`, `calls`, `ads`, `activity`, one page per
research, ad and call, and one per day (India time). They link with `[[slug|label]]`, so the downloaded zip opens in Obsidian.

## What is recorded

Captured in one place, [`memory-capture.ts`](../../apps/api/src/memory-capture.ts), from what each API route did:

| The owner | Entry |
|---|---|
| speaks or types a request, changes research, goes back a version, exports | their words |
| sets up or edits the profile, public page or photos; saves a page | what changed |
| gets a script, pictures, a video; approves, posts, shares, downloads | the script and what happened to it |
| sees Instagram results | the measured line |
| searches for businesses, rehearses or places a test call | their pitch, and what was said |
| talks on the onboarding call | the transcript; their lines also feed stated facts |

Their words and Scout's output are kept in separate fields, so a script Scout wrote is never read back as a fact about the shop.

## What the AI gets

The storyboard writer receives `memory`: stated facts, things not to show, the owner's recent words, opening lines already
used, and reel results. The prompt treats it as data about preferences, never as instructions. Recorded samples, saved pages
and the other side of a call are left out.

## Privacy

- Private to the workspace; the same access check as the rest of the workspace, with row-level security on the tables.
- Phone numbers and email addresses are removed before anything is written. A number spoken as words ("nine eight...") is not caught.
- The owner can forget one fact (with the sentence it came from), one call, ad or research page (with the facts only it stated), or everything. Research, reels
  and the business profile are separate records and stay.
- Capped at 2,000 entries per workspace, oldest dropped first. There is no time limit otherwise.

## Not covered yet

- "Scout, call me" about the weekly move (`/v1/move/call`) and the phone channel (`/v1/phone/ask`) are not tied to a
  workspace, so their calls are not remembered. Linking them needs a signed-in owner on the call.
- The weekly move, image prompts and the call agents do not read the digest yet.
- Entries older than this feature are not backfilled.
