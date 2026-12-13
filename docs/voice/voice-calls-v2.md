# Voice calls v2: smoother onboarding interview, better-informed B2B caller

Status: in progress (started 5 Dec 2026). Owner: Harsh. Target: before the 11 Dec freeze for the 13 Dec final.

Scout places two kinds of phone call through Bolna:

1. **The onboarding interview.** Scout calls the owner, asks four questions and fills their profile from the transcript.
2. **The B2B outreach call.** Scout calls a nearby business on the owner's behalf with the pitch the owner approved.

This doc records what is wrong with each, the evidence, what we decided, and the order of work.

## Decisions (5 Dec 2026)

| Question | Answer |
| --- | --- |
| Where did the cutting-in happen? | On a **phone call**. Not yet tried in the browser; assume it may happen there too. The owner also noted the call wasn't deducted from Bolna credits (every recent call record shows `billing_settled: false`). |
| Which onboarding agent do we change? | The **existing** one, `BOLNA_ONBOARDING_AGENT_ID` (already in `.env.local`). Update it in place; don't create a new agent. |
| Where do the approved prices and answers live? | **On the business profile**, so every pitch reuses them. Each pitch can still edit them. |
| How long may a B2B call run? | **3 to 4 minutes** is fine. We use 4 minutes. |

## How it works today

Both calls share one voice stack, built in `apps/api/src/bolna.ts`: Sarvam Saaras v4 hears the caller, Sarvam-105B writes the reply, Sarvam Bulbul ("Simran") speaks it, over Plivo telephony.

Settings read from the live agents on Bolna on 5 Dec:

| Setting | Onboarding | B2B outreach | What it does |
| --- | --- | --- | --- |
| `transcriber.endpointing` | 700 ms | 500 ms | Silence before Scout treats the caller's turn as finished |
| `incremental_delay` | 900 | 900 | Extra delay before Scout speaks after a partial transcript (Bolna doesn't state the unit) |
| `number_of_words_for_interruption` | **1** | **1** | Words the caller must say before Scout stops talking. Bolna's default is 2. |
| `noise_cancellation_level` | off | off | 60 to 100 when on |
| `call_terminate` | 180 s | 150 s | Hard call limit |
| `hangup_after_silence` | 12 s | 8 s | Hang up when nobody speaks |
| LLM `max_tokens` | 150 | 150 | Cap on each reply |

What each agent knows:

- **Onboarding:** only its four questions.
- **B2B:** six short fields (business name, who it calls for, one line about them, the offer, the next step, the language). Its prompt forbids quoting prices or promising anything: "the team will answer later".

Agents are created once by `apps/api/scripts/bolna-onboarding-agent.ts` and `bolna-outreach-agent.ts`. Changing one meant creating a new agent and swapping its id.

## Problem 1: Scout cuts in during the onboarding interview

### Evidence

From the five most recent onboarding calls (Bolna call records, 30 Nov to 5 Dec). In each, the owner paused to think mid-answer, Scout took the pause as the end of the turn and started a reply, and the owner's next words cut Scout off:

```
user:      मिठाइयाँ बेचता है।
assistant: ठीक है।
user:      बेचते हैं, कीमत होती है कुछ भी 250।
assistant: नोट कर                      ← cut off
user:      स्टार्ट होती है, बट 1 किलो मानिए 700-800 रुपये जाता है।
...
user:      हाँ। टिप्स।
assistant: माफ़ कीजिए,                  ← cut off
user:      दीपक स्वीट्स।
```

Two causes:

1. **0.7 s of silence ends the caller's turn.** People explaining their shop pause longer than that ("मतलब… हमारे यहाँ…").
2. **A single word stops Scout**, so any "हाँ", or shop noise heard as a word, makes Scout stop mid-sentence. Together they produce the "both talking at once" feel.

Scout also often answers with a bare "ठीक है।" / "समझ गई।", which gives the clash a turn to happen in.

### Changes

- `endpointing` 700 → **1100 ms**: wait longer before deciding the caller has finished.
- `number_of_words_for_interruption` 1 → **2** (Bolna's default): a stray word or noise no longer stops Scout.
- `noise_cancellation_level` off → **70** (moderate).
- `incremental_delay` stays 900, now set explicitly so it can't drift.
- Prompt: at most two short sentences and one question per turn. Never reply with only an acknowledgement; put it in the same sentence as the next question.
- LLM `max_tokens` 150 → **100**.
- Browser calls: not yet tested. If it happens there too, it may be Scout hearing its own voice through the speakers, which needs echo cancellation on the microphone. A separate fix.

### Verify

Place a real onboarding call to a number on the team list after the update. Compare the transcript with the one above: count replies that were cut off and bare acknowledgements. Expect replies to start a little later.

## Problem 2: the B2B caller can't answer questions

A shop owner who hears the pitch asks "kya cost hai?", "minimum kitna lena padega?", "delivery karte ho?". Today Scout can only say the team will follow up, and the call ends after 2.5 minutes.

### Changes

1. **A brief from the profile** (`businessBrief`, call variable `business_brief`). The caller gets the business's kind, products (up to 10), address, usual customers, languages and Google rating. **Not the profile's price range:** that's usually a retail range read from the website or Maps, so the caller states prices only from the approved answers.
2. **Owner-approved answers, saved on the profile** (decision above). Three optional fields:
   - **Prices you're OK to share**, e.g. "Filter coffee ₹450/kg, minimum 5 kg".
   - **Delivery, minimum order and payment terms.**
   - **Other answers**: short question-and-answer pairs.

   They're entered in a "When they ask" group on the pitch step (`/app/outreach`), pre-filled from the profile. Approving the pitch saves them back to the profile (`salesAnswers`, a manual edit) when they changed. The "Hear it on your phone" panel uses the answers as they read in the form, so the owner can test them before any business hears them. They reach the caller as `approved_answers` (`answersBrief`); with none, it reads "None approved."
   In simulated calls, an interested business asks "Rate kya hai, aur minimum kitna lena padega?" and Scout answers with the approved prices and terms. With no approved answers, nobody asks, so Scout never has to make a price up.
3. **Prompt rule:** answer questions in one or two sentences, only from the call details. Say a price, quantity, date or term only if it's written in the approved answers, exactly as written. Otherwise say the team will confirm. Never guess, round, discount or promise; don't take orders. Still says it's an AI and still stops at the first no.
4. **Longer calls:** `call_terminate` 150 → **240 s** (4 minutes), `hangup_after_silence` 8 → **10 s**. Each call costs more Bolna credit.
5. **Same turn-taking fixes:** endpointing 500 → **900 ms**, interruption after **2** words, noise cancellation **70**.
6. **After the call (optional, not built yet):** list "They asked about X and Scout couldn't answer" in the result, so the owner knows what to follow up on.

## Work order

| PR | Contents | Contracts change? |
| --- | --- | --- |
| A | Turn-taking settings for both agents, `--update <agent id>` on both agent scripts (Bolna `PUT /v2/agent/{id}`, full config, keeps an existing webhook), shorter onboarding turns, the 4-minute B2B call. Applied to the live agents and tested by phone. | No |
| B | Contracts: the business profile gains optional approved sales answers; `Pitch` can carry them. Its own PR, per `AGENTS.md`. | Yes |
| C | The profile brief and approved answers in the B2B call, the pitch-step fields (saved to the profile), the new prompt rule, the rates exchange in simulated calls. Checked at 1440 and 390 px. | No (uses B) |

**Order matters for the live B2B agent.** Part C's prompt uses `{{business_brief}}` and `{{approved_answers}}`, which only a server running part C sends. Update the live outreach agent with `--update` **after** part C is deployed, not before. Then place a real test call and ask about price and minimum order.

## Updating a live agent

Bolna's `PATCH /v2/agent/{id}` can't change turn-taking settings (it accepts only the name, welcome message, webhook, synthesizer and prompts), so the scripts use `PUT /v2/agent/{id}`, which replaces the whole config. Both scripts stay dry runs by default:

```sh
cd apps/api
tsx --env-file=../../.env.local scripts/bolna-onboarding-agent.ts                       # print the config
tsx --env-file=../../.env.local scripts/bolna-onboarding-agent.ts --update "$BOLNA_ONBOARDING_AGENT_ID"
tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts --update "$BOLNA_OUTREACH_AGENT_ID"
```

The agent id stays the same, so no env setting changes. Neither update places a call.

## Problem 3: dead air, "the call breaks in between" (13 Dec 2026)

The owner reported that both calls still feel broken mid-call. Nothing is wrong with the line itself: the browser SDK already asks for echo cancellation, noise suppression and auto gain, and Bolna carries the audio. The gaps come from the waits stacking up after the caller stops:

| Wait | Before | After |
| --- | --- | --- |
| `transcriber.endpointing` (the one wait for the caller to finish) | 1100 / 900 ms | unchanged |
| `incremental_delay` on top of it | 900 | **400**, the value in Bolna's own API examples |
| Sarvam-105B writing the reply, then Bulbul's first audio | about 1 s | unchanged |
| When the reply is still slow | silence | **backchanneling**: a short "hmm" after 3 s, at most every 5 s |

Two to three seconds of silence after every answer made the line sound dropped, and the caller started talking again just as Scout began, which is the "both talking at once" feel from problem 1 coming back the other way.

The onboarding interview also asks three more questions now (see `docs/voice/phone.md`), so it runs up to 5 minutes (`call_terminate: 300`) and hangs up after 15 s of silence instead of 12. Its answers become owner facts the storyboard writer reads.

Not yet: applying these to the live agents (`--update`, below) and a real call of each kind. Update the onboarding agent only after the server with the 5-minute transcript deadline is deployed; the B2B agent can be updated any time. If gaps remain, the next lever is the reply model: Sarvam-105B is the slowest step, and a faster model in Bolna would cut another second.
