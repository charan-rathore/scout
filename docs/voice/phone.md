# Phone channel (Bolna)

Scout can take a phone call. A Bolna voice agent (Sarvam Saaras for hearing, Sarvam-105B for thinking, Sarvam Bulbul for speaking)
talks to the caller. When the caller says what they noticed, or wants something changed, the agent calls Scout's
`POST /v1/phone/ask` with their words and reads back the `speak` field. The same engine runs behind it as in the web app:
the model proposes, the rules verify, Rewind re-runs only what changed.

```
caller ⇄ phone (Plivo) ⇄ Bolna agent ──scout_ask(session, utterance)──▶ Scout API /v1/phone/ask ──▶ Rewind + research
                                      ◀──── { speak: "Revision 2 is ready. …" } ────────────────────┘
```

## Safety

- **No public "create session" endpoint.** A session is an HMAC-signed token (`nonce.expiry.signature`) minted only by
  `scripts/bolna-call.ts` with `PHONE_SESSION_SECRET`. Forged, expired or malformed tokens get 401. Without the secret the
  `/v1/phone` routes do not exist.
- Each call's investigations live under their own private project (`phone-<nonce>`); one caller can never see or edit another's.
- At most 40 requests per call.
- **Quiet hours:** `bolna-call.ts` refuses to dial between 22:00 and 08:00 India time unless `--override-quiet-hours` is passed.
  Both scripts are dry runs unless you add `--apply` / `--go`.
- The Bolna key lives in your env and is only used by the two scripts; it is sent as a header, never in a body.

## Set up (nothing here places a call)

1. The Scout API must be reachable from the internet (Bolna's servers call it): the hosted gateway, or a temporary tunnel
   (`ngrok http 8787`). Run it with `PHONE_SESSION_SECRET` set.
2. Preview, then create the agent:
   ```bash
   cd apps/api
   PUBLIC_URL=https://<your-scout-api> ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-agent.ts          # preview only
   PUBLIC_URL=https://<your-scout-api> ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-agent.ts --apply  # creates the agent
   ```
   Put the printed agent id in your env as `BOLNA_AGENT_ID`.
3. A calling number is **not** required: the call script omits `from_phone_number`, and Bolna then calls from its default number
   (Bolna's API quickstart: "Omit `from_phone_number` to use Bolna's default number, or set it to one of your purchased numbers").
   Set `BOLNA_FROM_NUMBER` only if you buy or connect your own number. (An earlier version of this page said a purchased number was needed; that was wrong.)

## Place the demo call

```bash
cd apps/api
./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-call.ts --to +91XXXXXXXXXX          # dry run: shows the masked number, quiet-hours status
./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-call.ts --to +91XXXXXXXXXX --go     # dials
```

Say, for example: *"Yeh opening interesting hai, similar Indian sunscreen ads dikhao aur check karo ki customers white cast ki
complain karte hain ya nahi."* Then *"Actually, only under 500, keep the customer research."* Then *"Go back to the original."*

## Onboarding interview (PHONE-02)

A second, separate Bolna agent interviews a business owner for up to 5 minutes and fills their profile. It is not the research agent above: it has no tools, ends itself at 5 minutes (`call_terminate: 300`), and opens by saying the call is recorded and that notes go into their Scout profile. It asks four things for the profile: what they sell and their price range, who buys, who they are compared with, and their customers' languages. Then three for the reels: since when the shop has run and who started it, what makes it different (an ingredient, a method, a habit), and the item customers come back for plus a landmark nearby. (What customers complain about is not asked: the profile can only hold customer quotes that are verified against real reviews.)

1. Create the agent (preview first; neither command places a call):
   ```bash
   cd apps/api
   PUBLIC_URL=https://<your-scout> BOLNA_WEBHOOK_SECRET=<16+ random characters> ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-onboarding-agent.ts          # preview only
   PUBLIC_URL=https://<your-scout> BOLNA_WEBHOOK_SECRET=<16+ random characters> ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-onboarding-agent.ts --apply  # creates the agent
   ```
   `PUBLIC_URL` and `BOLNA_WEBHOOK_SECRET` are optional; together they make Bolna post each finished call to `/v1/onboarding/call/webhook/<secret>`. Without them the profile page polls Bolna instead.
2. Put the printed agent id in `BOLNA_ONBOARDING_AGENT_ID`, with `BOLNA_API_KEY`, on the server (and `BOLNA_WEBHOOK_SECRET` if you used one). The server refuses to start with these set unless Google sign-in is configured, because the call costs money.
3. On the business profile page the owner ticks a consent box that covers the recording, the profile notes and the memory, then either enters an Indian mobile number (Bolna calls it) or talks in the browser (Bolna's `@bolna/web-call` SDK, with the session minted by the Scout API so the Bolna key never reaches the browser).
4. When the call ends, the transcript goes into the workspace's [user memory](../architecture/user-memory.md) with phone numbers and email addresses removed (the call record itself holds neither a transcript nor a number). The owner can read and delete it. Scout then reads it once and fills the profile fields the owner said (offerings, price range, audience, competitors, languages) marked `interview`. It never overwrites a field the owner edited, and it sets the profile back to unconfirmed so they review it. The story answers (how it started, what makes it different, the item people come back for, a landmark, an offer the owner named) become owner facts in "What you told Scout", which the storyboard writer reads as business data; a replay sample adds none. Each story fact is one labelled line ("How it started: since 1986") that the call's memory entry carries too, so forgetting the call forgets its story facts, and forgetting one fact takes its line off the call.

Interviews require sign-in and an existing profile. Phone calls accept Indian mobile numbers (`+91` and 10 digits) from 08:00 to 22:00 India time. Browser calls are available outside those hours. The per-workspace limit defaults to `0` (disabled) in `ONBOARDING_CALLS_PER_PROJECT_PER_DAY`. The site-wide `ONBOARDING_CALLS_PER_DAY` limit also defaults to `0` (disabled). Set either to a positive number to cap calls per day. Without the Bolna settings, replay mode shows a labelled sample interview and places no call.

Bolna may report a disconnect before its transcript is ready. Scout keeps checking and can recover the latest interview if Bolna finalizes it after Scout reported a failure. The onboarding agent waits for 1.1 s of silence (the B2B caller 0.9 s) so callers can pause to think; see [voice calls v2](voice-calls-v2.md) for the turn-taking and dead-air settings.

Known limits: Bolna does not document a signature for its webhook, so the secret in the URL path stands in for one. Nothing checks that the number belongs to the person asking, so the daily caps are the guard against misuse; a one-time code would be the next step. Bolna's docs page and its SDK README name different browser-session endpoints; Scout uses the SDK README's `/web-call/freeswitch-session`.

## B2B outreach caller (V2-B2B-01)

A third agent calls businesses for a B2B owner, with the pitch the owner approved on `/app/outreach`. It has no tools. It first asks for the business by name, then says it is Scout, an AI assistant calling for the owner's business, makes the offer, and stops at the first no. If asked not to call again it says so and ends the call.

1. Create it (preview first; neither command places a call):
   ```bash
   cd apps/api
   ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts          # preview only
   ./node_modules/.bin/tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts --apply  # creates the agent
   ```
   Created on 6 Dec 2026 as `90ab28d4-52c8-4a92-b3fe-41e678ee5a7c`.
2. Set `BOLNA_OUTREACH_AGENT_ID`, `BOLNA_API_KEY` and `OUTREACH_TEST_NUMBERS` (the team's own phones, comma-separated, E.164) on the server. Google sign-in is required.
3. Calls to businesses from the search are **simulated**: real promotional AI calls in India need TRAI A2P registration first. The server dials for real only a number on `OUTREACH_TEST_NUMBERS`, never between 22:00 and 08:00 IST, at most `OUTREACH_TEST_CALLS_PER_DAY` (default 20) a day. A team member answers and plays the business.
4. To hear it: on `/app/outreach`, once the pitch is drafted, use **Hear it on your phone** (beside the steps on desktop, below them on phones). The number field is there from the first step; the call button appears once the pitch is drafted. Enter a number from `OUTREACH_TEST_NUMBERS`; Scout plays the call it would make to the first business picked, with the pitch as it reads at that moment, then shows the outcome and transcript. `GET /v1/outreach/test-call` tells the panel whether the server can dial right now.

Per-call details reach the agent as Bolna `user_data` (`prospect_name`, `caller_business`, `about`, `offer`, `next_step`); Bolna fills `{{name}}` in the prompt and welcome message. After the call, Scout reads Bolna's transcript and sets the outcome by fixed rules: do not call, wrong number, not interested, call back, interested.

## Costs

A call spends Bolna wallet credits per minute (telephony plus the bundled speech and model). A typical demo call is 1 to 2 minutes.
Check `curl https://api.bolna.ai/user/me -H "Authorization: Bearer $BOLNA_API_KEY"` for the wallet before and after.

After changing the agent's welcome line or prompt in `apps/api/src/bolna.ts`, run the agent script in step 1 again so Bolna speaks the new disclosure.
