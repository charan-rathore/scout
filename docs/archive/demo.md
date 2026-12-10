# Demo video script (3:00 maximum, YouTube public or unlisted)

The brief: the main task is done by speaking, and the video must show the product working. Record the screen **with your
own voice on the mic**, in **Chrome**, in a quiet room. Upload to YouTube (public or unlisted). Vimeo and Drive links are
rejected, and anything over 3:00 fails verification. Aim for **2:50**.

## Choose how to record

| | Setup | Shows | Use when |
|---|---|---|---|
| **A. With your keys (recommended)** | Docker with a private `.env` (below) | Sarvam voice, **live research with real links**, the **Google Doc** export | The real take. Costs a few cents. |
| **B. Keyless, like a judge** | `docker compose up` | Badge **AI · Scout cloud**, recorded sample data, Markdown export | Showing that it starts with no keys. |
| **C. The live link** | https://scout-cloud.vercel.app | Sarvam voice on recorded data, no install | A quick take. No Google Doc (Composio is deliberately off on the public site, otherwise anyone could create documents in your Drive). |

### Setup for A (about 3 minutes)
```bash
cd <the repo>
# a private .env with ONLY what the video needs (never `cat` it on screen); .env is gitignored
grep -E '^(SARVAM_API_KEY|COMPOSIO_API_KEY|COMPOSIO_USER_ID|TREG_TOKEN)=' /path/to/your/.env.local > .env
echo "SCOUT_MODE=live" >> .env        # real research; use SCOUT_MODE=replay for labelled sample data
docker compose down -v && docker compose up --build -d
curl -s localhost:8080/v1/health        # expect "mode":"live" and "googleDocs":true
rm .env                                  # after recording
```
The badge next to the mic should read **AI · Sarvam**. Google Docs must already be connected for `COMPOSIO_USER_ID`
(`apps/api/scripts/composio-connect.ts`); it is.

## Before you press record
- [ ] Chrome, clean profile, zoom 110%, one tab, notifications off, phone on silent.
- [ ] Mic works: `chrome://settings/content/microphone`, pick the right input, tap **Tap and speak** once at
      `http://localhost:8080/app` and allow the prompt, then reload. Laptop volume about 60% so the spoken reply is audible
      but does not feed back into the mic.
- [ ] Do one full rehearsal and time it. In **live** mode run the journey once first so the first take is quick.
- [ ] Check credits: Sarvam dashboard (the cloud and your key share the same account); Treg balance if using live mode.
- [ ] Keep the Google Doc tab from the last rehearsal closed; the video should create a fresh one.

## Script (one investigation, in this order)

1. **(0:00) The problem, one line.** *"Small-business owners learn from competitor ads by screenshotting, switching tabs and
   typing English prompts. Scout lets you just talk."* Show the terminal reaching healthy (cut the build wait).
2. **(0:12) Open** `http://localhost:8080/app`, choose **The sample sunscreen ad**, and point at the captured ad, the **AI · Sarvam** badge and the
   **Live research** (or **Replay: sample data**) badge. Say which one it is, once.
3. **(0:22) Speak, in Hinglish.** Tap **Tap and speak**:
   > *"Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast."*
   It stops when you stop. Point at **"I heard …"** and the chips (*sunscreen · white cast · Indian brands only*): that is the
   model's understanding, shown before you trust it. Evidence lands by column and Scout **reads the summary aloud**. Click
   one customer post: source, provider, time, live or replay.
4. **(1:00) Change your mind, in Hindi.** Switch to **हिन्दी**, tap the mic:
   > *"असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो"*
   The chips gain **under ₹500**; the diff chips read *Price capped at ₹500 · Customer research retained*; the receipt shows
   only the changed searches ran. Say it plainly: **"Nothing restarted."**
5. **(1:35) Go back, by voice.** *"पहले वाले पर वापस जाओ"* Revision 3 appears with **no new searches**.
6. **(1:50) Export to Google Docs, by voice.** *"ब्रीफ को गूगल डॉक्स में भेजो"* The panel on the right shows
   **Open in Google Docs**: click it and a **real Google Doc** opens. Scroll it for 15 seconds: numbered sources that are real links, hypotheses labelled as hypotheses, the live/replay label.
7. **(2:25) It asks instead of guessing.** Click **New investigation**, remove the captured ad (×), tap the mic:
   *"इसके जैसे और दिखाओ"* Scout **asks out loud, in Hindi**, which product you mean.
8. **(2:45) Close:** *"Changing your mind shouldn't mean starting over. Scout is a voice-first research agent for Indian
   small business: it starts with one command, works without keys, and gets full Sarvam voice from a hosted cloud. Code and
   deck are linked below."* Stop by 3:00.

## If something breaks
| Symptom | Say | Do |
|---|---|---|
| Badge says **Offline mode** | "Without the AI cloud it falls back to the browser's own speech." | Fine to continue in Chrome; it is the designed fallback. If you want the AI take, check credits and `curl https://scout-cloud.vercel.app/v1/health`. |
| Mic button disabled, "needs Chrome or Edge" | | Use Chrome. |
| "The microphone is blocked" | | Lock icon in the address bar → allow microphone → reload. |
| "I didn't hear anything" | | Tap again, closer to the mic. |
| It heard a Hindi number wrong | | Say it as digits ("500 rupaye se kam") or switch to English: "under 500 rupees". |
| Google Doc step shows a Markdown brief and a link | "Google isn't connected, so it hands me a Markdown brief and a Connect Link." | Open the link, approve, say it again. |
| A column says "Couldn't finish" | "One source timed out; the rest is intact. That's on purpose." | Continue. |
| No spoken reply | | Check **Read results aloud** and the system volume. |
| Cloud answers "daily budget used up" | "It protects the credits, then falls back." | Use setup A (your own key) for the take. |

## Rules for the video
- Never describe replay results as live. The badge says which it is; say it out loud once.
- The 3:00 limit is enforced. Trim in an editor; do not speed up speech.
- Show no keys: do not `cat` `.env`, and keep the Vercel and Sarvam dashboards off screen.
- The YouTube video must be public or unlisted. Check it plays while signed out before you submit.

## Optional, only if the phone channel works by then (20 seconds, replaces part of step 5)
Place the call with `docs/voice/phone.md`; show the phone receiving the call, say *"only under 500, keep the customer research"*,
and show the revision in the app. It needs a Bolna number and must not be done between 22:00 and 08:00 IST.
