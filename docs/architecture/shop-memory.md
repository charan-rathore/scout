# Shop memory: what Scout keeps for a signed-in shop, and why it's worth paying for (design, 2026-12-11)

Status: stated facts and the [user memory](user-memory.md) (MEM-01) are built; the graph, rival watch and prompt caching below are design only. Builds on VMEM (`voice-memory-and-agency.md` §2).

## The question behind the request

The owner asked for "a prompt caching graph layer around the conversations". Two different things are in that sentence:

- **Prompt caching** is a provider feature (Anthropic, OpenAI, Sarvam's LLM gateway): an identical prompt prefix is
  reused for about 5 minutes, so it is cheaper and faster. It remembers nothing. Scout should use it, for cost: the
  shop's profile and memory become a stable prefix that every turn reuses.
- **A memory graph** is what makes Scout personal: what this shop sells, what its customers say, which rivals it watches,
  what it posted and how that did, what the owner decided. This is the product.

## Two tiers, one wall between them

| | Anyone (no sign-in) | The signed-in owner of the shop |
|---|---|---|
| Street lookup, charts, weekly move | yes, built from public listings, reviews and ads | yes |
| What is stored | nothing personal: a 30-minute cache of public listing data | the shop's memory graph, private to the workspace |
| Last week vs this week | no | yes: "your reviews went 2,869 → 2,901; Ramkoomal started ads on Tuesday" |
| Reel results loop | no | yes: Instagram reach and saves feed next week's move |
| Rival watch | no | yes: a note when a named rival starts ads or jumps in rating |
| Owner's own facts | no | yes: prices, timings, festival plans, what not to promote |

The public lookup works for anyone, including people who aren't the owner, and that is deliberate: it only shows what
is already public. Anything the owner tells Scout, or that comes from their connected accounts, lives behind sign-in,
scoped by workspace with row-level security. That's the same wall the workspace already has (`supabase/migrations/0006`).

## The graph

```
Shop ──sells──► Product (kaju katli, ₹95 sambar vada)       source: owner said | listing | menu page
  │  ──said by customers──► Phrase ("fresh", "quality")     source: review id, count, tone
  │  ──competes with──► Rival (Ramkoomal)                    source: Maps search, distance, ads seen
  │  ──near──► Driver (3 schools, 2 temples)                 source: OpenStreetMap
  │  ──posted──► Reel ──measured──► Result (reach 1,240, saves 38)   source: Instagram via Composio
  │  ──decided──► Decision ("no discounts in Navratri")     source: owner's words, event id (VMEM)
```

Every node keeps its source and time, like the evidence receipts. A correction supersedes a node (VMEM event); it
is never edited in place, so "go back" works and nothing silently changes.

## How a turn uses it

1. Build the prefix once per shop: profile + top facts from the graph, stable order. This is the part prompt caching
   reuses.
2. Append only what changed since the last turn (new reviews, new results), then the owner's words.
3. After the turn, write new facts back as events: what the owner stated, what they chose. Scout's own guesses are never
   stored as facts.

## Why an owner would pay

What's worth paying for is what only their own account can produce: last week compared with this week, their reel's
results turned into the next reel, a warning when a rival moves, and Scout remembering their prices and festival plans
so they never repeat them. Each of these needs history and private data, so a free visitor can't get it.

## Open decisions for the owner

- Storage: Supabase Postgres (tables `shop_facts`, `shop_edges`, append-only) vs a graph store. Postgres is enough at
  this size and keeps RLS in one place. Recommended.
- Retention: keep facts until the owner deletes them, with one "forget my shop" action that deletes the workspace's
  graph.
- Which LLM call gets the cached prefix first: the weekly move explanation, or the storyboard writer.
