# Demo video script (3:00 maximum, YouTube public or unlisted)

The brief: the main task is done by speaking, and the video must show the product working. Record the
screen **with your own voice on the mic**, in **Chrome**, in a quiet room. Upload to YouTube (public or
unlisted). Vimeo and Drive links are rejected, and anything over 3:00 fails verification.

## Setup (10 minutes before)
- [ ] Fresh terminal in the repo. `docker compose down -v` first so the video starts from nothing.
- [ ] Chrome, clean profile, zoom 110%, no other tabs, notifications off.
- [ ] Mic works: open `chrome://settings/content/microphone`, pick the right input, speak once at
      `http://localhost:8080/app` to accept the permission prompt (then reload).
- [ ] Phone on silent, laptop volume at ~60% so the spoken reply is audible but doesn't feed back into the mic.
- [ ] Do one full rehearsal. Time it. Re-record if over 2:50.
- [ ] Decide **replay or live** and say which one it is. The default is replay; the badge in the header says so.
      If you use live: `SCOUT_MODE=live TREG_TOKEN=… docker compose up`, run the journey once to warm the cache.

## Script
1. **(0:00) The problem, one line, over the terminal.** *"Small-business owners learn from competitor ads
   by screenshotting, switching tabs and typing English prompts. Scout lets you just talk."*
   Type `docker compose up --build`. (Cut the build wait in editing; show it reach "healthy".)
2. **(0:15) Open the workspace** at `http://localhost:8080/app?demo=sunscreen`. Point at the captured ad
   (the sample at 0:03) and the replay badge. *"This is recorded sample data, labelled as such."*
3. **(0:25) Speak, in Hinglish.** Tap **Tap and speak** and say:
   > *"Yeh opening interesting hai. Find similar Indian sunscreen ads and check whether customers actually complain about white cast."*
   The transcript fills in as you talk, it sends when you stop, evidence lands by column, and Scout **reads the
   summary aloud**. Click one customer post: the inspector shows source, provider, retrieval time, replay/live.
4. **(1:10) Change your mind, in Hindi.** Switch to **हिन्दी** if not already, tap the mic and say:
   > *"असल में पाँच सौ रुपये से कम वाले प्रोडक्ट दिखाओ, कस्टमर रिसर्च रहने दो"*
   Show the chips: *Price capped at ₹500 · Comparable ads need refreshing · Customer research retained ·
   Price checks added*, and the stat line (2 new searches, 6 reused). Say it plainly: **"Nothing restarted."**
5. **(1:55) Go back, by voice.** Tap the mic: *"पहले वाले पर वापस जाओ"*. Revision 3 appears with **no new searches**.
6. **(2:15) Ask something unclear.** Click **New investigation**, remove the captured ad (×), tap the mic and say
   *"find more like this"*. Scout **asks out loud** which category you mean. This shows it asks instead of guessing.
7. **(2:30) Make the brief.** Say *"brief banao"* or click **Make the brief**. Show numbered sources and
   hypotheses labelled as hypotheses.
8. **(2:50) Close:** *"Changing your mind shouldn't mean starting over. Scout is a voice-first research assistant
   for the Indian small business. Code and deck are linked below."* Stop by 3:00.

## If something breaks
| Symptom | Say | Do |
|---|---|---|
| Mic button disabled, "needs Chrome or Edge" | | Use Chrome or Edge. Typing the same sentence still works if you must continue. |
| "The microphone is blocked" | | Click the lock icon in the address bar → allow microphone → reload. |
| "I didn't hear anything" | | Tap again, closer to the mic. Check the input device. |
| Recognition garbles a Hindi number | | Say it as digits ("500 rupaye se kam"), or switch the language to English and say "under 500 rupees". |
| A column says "Couldn't finish" | "One source timed out; the rest is intact. That's on purpose." | continue |
| No spoken reply | | Check the **Read results aloud** box and the system volume; some machines lack a Hindi voice, so try English. |
| Docs export fails | "It falls back to Markdown, so you never lose the brief." | show Markdown |

## Rules for the video
- Never describe replay results as live. The badge says which one it is; say it out loud once.
- The 3:00 limit is enforced. Trim in an editor; don't speed up speech.
- The YouTube video must be public or unlisted. Check it plays while signed out before you submit.
