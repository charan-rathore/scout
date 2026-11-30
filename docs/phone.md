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

## Costs

A call spends Bolna wallet credits per minute (telephony plus the bundled speech and model). A typical demo call is 1 to 2 minutes.
Check `curl https://api.bolna.ai/user/me -H "Authorization: Bearer $BOLNA_API_KEY"` for the wallet before and after.
