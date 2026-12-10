# Scout's harness: prompt caching, getting to know the owner, and "On you / On others" (10 Dec 2026)

Design, not code. It decides what goes in each prompt, in what order, where the cache markers sit, which cache key each call carries, and how Scout learns the owner without losing the cache. It also defines the home screen the owner asked for, modelled on HelloSol's "On you / On others" and Kiwi's text-first habit.

## 1. What caching actually rewards (sources at the end)

- Prompt caching is exact prefix reuse: the provider keeps the computed attention state for an identical opening of the prompt. **One request-specific field placed before the cache boundary drops the hit rate to zero** [1].
- Providers differ. Anthropic needs explicit `cache_control` breakpoints (up to four, 5-minute default TTL) [2]. OpenAI from GPT-5.6 takes `prompt_cache_key` and explicit breakpoints, with a 30-minute minimum; Gemini caches implicitly with no guaranteed lifetime [1]. OpenRouter passes each provider's caching through, uses `session_id` (or `prompt_cache_key`) for sticky routing to the provider whose cache is warm, and translates markers between providers but **drops TTLs** on the way [3][4][5].
- Measured on real agents: 49 to 80% lower token cost; Anthropic's Claude Code team treats a drop in cache hit rate as an incident [6].
- Prices differ: cache reads cost 0.1x to 0.5x of input, writes from free to 2x, so a cache that is written and never read costs more than no cache [5].

## 2. Scout's prompt layout: stable to volatile

Every model call Scout makes (understanding, weekly move, storyboard, profile, interview notes) is assembled in four layers, always in this order. A layer may only change when everything above it is unchanged.

| Layer | What it holds | Changes when | Marker |
|---|---|---|---|
| **L0 · House** | Task system prompt, craft and casting rules, output schema, tool definitions | We ship a new prompt version | Breakpoint 1, longest TTL the provider allows (1 h where offered) |
| **L1 · Shop** | Confirmed business profile, customer voice quotes, catchment card, the owner's style card (§4), serialized canonically: sorted keys, no timestamps, no ids that differ per request | The owner confirms a profile edit, or the style card is rebuilt (at most once a day) | Breakpoint 2 |
| **L2 · Conversation** | This session's turns so far, append-only, oldest first | Every turn (appends only, never edits earlier turns) | Breakpoint 3 on the last completed turn |
| **L3 · Now** | Today's date, the new utterance, this run's research evidence, retrieved web text | Every call | Never before a breakpoint |

Rules that keep the cache warm:
1. **Nothing volatile above L3.** The current date, request ids, "you are talking to X at 9:40 pm" and random example ordering are the usual cache killers. Dates go in L3 only.
2. **Canonical JSON for L1:** the same profile must serialize to the same bytes every time (stable key order, rounded numbers, no `updatedAt`).
3. **Pin the model per task when caching matters.** A cache is per model and per provider; `openrouter/auto` may switch models between calls and lose it. Use `openrouter/auto` for exploration only; set `OPENROUTER_MODEL` (PR #208) for production tasks with long prefixes.
4. **Prefix length floor:** below the provider's minimum (often around 1,024 tokens) nothing is cached, so very short calls such as intent parsing skip markers and rely on being cheap.

## 3. Cache keys and routing

| Call | `session_id` / `prompt_cache_key` | Why |
|---|---|---|
| Understanding a spoken turn | `scout:{projectId}:conv:{conversationId}` | Turns in one conversation share L0 to L2 |
| Weekly move | `scout:{projectId}:shop:{profileVersion}` | Same shop and profile share L0 and L1 all week |
| Storyboard (first draft and repairs) | `scout:{projectId}:board:{investigationId}:{revision}` | A repair pass reuses the whole first-draft prefix |
| Business profile from a link | none | One-off; caching would only add write cost |

Never put the owner's phone number, name or any personal data in a cache key: keys are hashed into provider routing, and ids suffice. Record `cached_tokens` from each response's usage in the brain trace (PR #208 already logs tokens and cost), and alert when a task's hit rate falls below its baseline.

**Voice-specific caching (no model needed):**
- **Fixed lines Scout says often** ("Haan, sun raha hoon", "Ek minute, dekh raha hoon", the consent line) are synthesized once per voice and language, stored by `hash(text, voice, lang)`, and played instantly. That is zero TTS cost and no wait on the most common turns.
- **Same question, same day, same shop:** "Is hafte kya chalega?" asked twice on one day returns the move Rewind already stored, keyed `move:{projectId}:{date}:{profileVersion}`, with no model call at all. Speech-to-text can't be cached; it is per utterance.

## 4. Getting to know the owner without breaking the cache

Scout gets better per shop through a small **style card** in L1, rebuilt at most once a day from what the owner did, not from what a model guessed:
- moves the owner approved or rejected, and why if they said why;
- hooks and voice-over lines they edited, before and after;
- the language mix they speak in (Hindi, Hinglish, English) and the words they repeat (product names, customer names);
- what actually sold (orders counted against the holdout).

It is a short, versioned document (under about 400 tokens), so a change creates one new cache version a day at most. Raw history stays in Rewind and Voice Memory; only the summary enters prompts. The owner can hear and edit it ("Scout, tum mere baare mein kya jaante ho?"), and every line keeps its source.

## 5. "On you / On others": the owner's home screen

HelloSol splits work into what is **on you** (waiting for your action) and what is **on others** (you are waiting on someone). Kiwi, a proactive assistant on iMessage and WhatsApp, texts first when something needs attention and acts when the user replies "yes" [7]. Together they are the shape Scout's home should take: no tabs, two lists, one word to act.

**On you** (needs the owner's "haan" or a word):
- This week's move is ready: hear it, say "haan" to make the reel.
- The reel is ready: watch it, say "haan" to send to regulars, set as Status, or post.
- A customer asked something Scout couldn't answer.
- The profile has new details from the call: confirm them.

**On others** (Scout is waiting, nothing for the owner to do):
- The reel is rendering.
- 14 regulars got the price card; 3 replied, 2 orders so far.
- 5 customers were asked for a review; 1 has posted.

Rules:
1. Every item is one spoken line plus one action, and says where it came from.
2. "On you" never holds more than three items; the rest wait, newest first.
3. Each item can be done by voice: hold Space or tap Scout and say "haan", "baad mein" or "nahi".
4. Items come from records Scout already keeps (Rewind revisions, storyboards, render jobs, call records). Nothing is invented to fill the list; an empty "On you" says "Sab ho gaya."

For the finale, the first slice is the three items Scout can show today: the move (from Rewind), the reel (storyboard and render jobs) and profile confirmation. Customer replies and review counts wait for the WhatsApp path.

## Sources

1. Vercel, prompt caching across providers: https://vercel.com/i/prompt-caching-across-providers
2. Alex Cloudstar, prompt caching in 2026 (Anthropic vs OpenAI vs Gemini): https://dev.to/alexcloudstar/prompt-caching-in-2026-anthropic-vs-openai-vs-gemini-for-production-apps-433i
3. OpenRouter, prompt caching guide: https://openrouter.ai/docs/guides/features/prompt-caching
4. OpenRouter, prompt caching and sticky routing: https://openrouter.ai/blog/tutorials/prompt-caching-sticky-routing/
5. TrueFoundry, OpenRouter prompt caching, when it saves and when it costs more: https://www.truefoundry.com/ja/blog/openrouter-prompt-caching-when-it-saves-money-and-when-it-quietly-costs-more
6. Firecrawl, prompt caching: how it works and keeping it hitting: https://www.firecrawl.dev/blog/prompt-caching
7. Kiwi, proactive assistant on iMessage and WhatsApp: https://completeaitraining.com/ai-tools/kiwi/
