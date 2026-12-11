# 11 Dec 2026: backend test, X research, enrichment sources

Branch `claude/enrich-progress-footer`. Owner asked for an aggressive backend test, a real "thinking" view with enriched
data, a better footer and colours, a living backdrop after sign-in, and a 30-minute X pass.

## 1. Backend test: 12 real shops on production (`/v1/weekly-move`)

Run from the owner's browser against scout-cloud.vercel.app (the sandbox cannot reach the site).

| Query | Status | Time | Shop matched | Rivals | Reviews read | Phrases |
|---|---|---|---|---|---|---|
| maps.app.goo.gl short link | 201 | 23.1 s | Asha Tiffins | 10 | 18 | 6 |
| Ajanta Sweets, Civil Lines, Bareilly | 201 | 31.1 s | Ajanta Sweets | 10 | 14 | 6 |
| Brahmin's Coffee Bar, Basavanagudi | 201 | 29.8 s | Brahmins' Coffee Bar | 10 | 19 | 6 |
| Haldiram's, Chandni Chowk | 201 | 22.5 s | Haldiram's - Chandni Chowk | **1** | 19 | 6 |
| Theobroma, Bandra West | 201 | 35.9 s | Theobroma - Pali Hill | 10 | 21 | 6 |
| Anand Sweets, Jayanagar | 201 | 33.0 s | Anand Sweets - Jayanagar | 9 | 22 | 6 |
| Karachi Bakery, Banjara Hills | 201 | 34.1 s | Karachi Bakery - Banjara Hills | 10 | 16 | 6 |
| Ganesh Kirana Store, Koramangala | 201 | 22.2 s | Ganesh Provision Store | 3 | 8 | **1** |
| Fabindia, Khan Market | 201 | 35.6 s | Fabindia, Khan Market | **2** | 25 | 6 |
| google.com/maps/place/... long link | 201 | 38.6 s | Vidyarthi Bhavan | 10 | 24 | 6 |
| Sharma Tailors, Lajpat Nagar | 201 | 23.1 s | Sharma Textiles & Tailors | 10 | **1** | **0** |
| Mother Dairy booth, Mayur Vihar | 201 | 30.3 s | Mother Dairy | 8 | 9 | 1 |

Findings and what changed:
- **12/12 answered**, both Maps link shapes resolve. Cost 3,690 to 7,440 micro-USD a shop (4 to 9 calls).
- **22 to 39 s per shop**, while the page showed a fake 1.4 s ticker that reached its last step in about 4 s and then
  sat. Fixed: `/v1/weekly-move/stream` streams each real step (NDJSON) with what it found.
- **Phrase mining counted the shop's own name and generic words** ("ajanta", "customer") and quoted a 5-star review as
  a "quality" complaint. Fixed: the shop name and generic words are excluded; a complaint quotes a low-star review.
- Thin data for brands with one outlet in an area (Haldiram's 1 peer, Fabindia 2) and for tiny shops (1 review). The
  charts handle it (cards hide below 2 or 3 points; an empty "what customers say" card tells the owner to ask for reviews).
- Not fixed yet: Haldiram's is matched as "Family restaurant", so its peers are restaurants, not mithai shops.

## 2. Voice: why "I didn't hear anything" with Wispr Flow on

With Wispr Flow in hands-free mode on a Mac, Chrome's mic can get silence. Scout's recorder then ended the turn as quiet
and never read the text Wispr pasted. Fixed: a silent turn waits for Wispr's inbox first; the inbox keeps focus when a tap
moves it. Verified with audio played through Chrome's fake mic (speech-shaped test audio, no TTS available here):

| Audio | Result |
|---|---|
| Normal speech, two phrases with a 0.6 s pause | heard as one turn, sent to transcription about 1.3 s after it ended |
| Quiet speech (RMS 0.007, far from the mic) | heard, sent |
| Silence | quiet turn, "I didn't hear anything" |
| Silence, Wispr Flow running | no error; waits for Wispr's text |

Still needs a test on the owner's Mac with real Wispr Flow.

## 3. X (via Firecrawl's x-com provider), 10 to 11 Dec

Long queries return nothing; one to three words work.
- **FRAI, 9 Dec:** asked the Centre for a ₹1,000 minimum order on Blinkit, Zepto and Instamart. Cited about 2 lakh
  kirana closures in metros and Tier-1 cities, 20 to 30% footfall drops, and proposed "Bharat Kirana" cooperatives on
  ONDC in 10 cities. A demand, not policy. The Hindu ran "18.5 lakh kirana stores will shut down by 2030-31".
  Pushback on X: it hurts consumers; "help kiranas digitise and compete" (India_TIB). That is Scout's pitch.
- A kirana idea from replies: sign up 50 to 100 nearby households and deliver with one or two helpers at wholesale
  prices. Scout could find those households' questions in reviews and write the WhatsApp message.
- **Sarvam for Developers, 10 Dec:** a guide to voice agents with Sarvam APIs and LiveKit (58 likes). Next step for
  real-time turn-taking and barge-in.
- Build for Bharat chatter: teams posting "Top 500 of 75,000+", finale 13 Dec.
- **Monid** open-sourced "OpenGrowth" (reverse-reddit, reverse-youtube, reverse-ugc "copy how Wispr Flow got 100M+
  views"). Relevant to the distribution story once the Monid connector is added.

## 4. YC-style landing pages (web)

The repeated finding: clarity beats motion; carousels that slide on their own bury the pitch; proof goes before the
scroll. Scout's hero already puts a working lookup first; the new live steps make that proof visible within 3 s.

## 5. More public data to enrich a shop (next)

| Source | What it adds | Status |
|---|---|---|
| OpenStreetMap Overpass | every mapped shop within 500 m by kind | **blocked tonight**: overpass-api.de has banned the network we test from; two mirrors returned errors. Not shipped. |
| Listing coordinates from Google (already fetched) | the street plot | shipped (`lat`/`lng` on StreetPlace) |
| Firecrawl in the app (needs `FIRECRAWL_API_KEY`) | the shop's own site, Instagram bio, JustDial/Zomato pages | not started; key needed |
| Google Business Profile via Composio | owner's own reviews, search keywords, daily metrics | after the freeze |
| Firecrawl Alexandria "new store local launch plan" skill | competitor review momentum, search interest by area | worth a look after the freeze |

## 6. Onboarding research (11 Dec, 02:00) and what it changed

Papers found through Firecrawl's paper index, and a ChatGPT pass ("Design Scout Voice UX"):
- **BizChat** (Romero Lauro, Gautam, Kotturi, arXiv 2505.08493, 2025): small-business owners are held back less by
  prompting than by "accessory skills" (keyboard shortcuts, editing, browser literacy). So the hero asks for no
  shortcut and no prompt: tap the bird and talk, or paste with one button.
- **FormBharo** (Dalmia, Midha, Doshi, arXiv 2608.06027, 2026): a voice agent for low-literacy users in rural India
  works when the model is paired with deterministic validation and flow control. Scout's hero turn rules
  (`hero-talk.ts`) and fixed-rule report follow that.
- **Visualisation onboarding** (arXiv 2607.03023, 2026) compares static, scrollytelling and chatbot onboarding.
- From ChatGPT, with its own UNVERIFIED flags: Avaaj Otalo (CHI 2010) users preferred keys to speech for menus, so
  decisions are taps, conversation is voice; Medhi et al. (text-free UIs, 2007) found graphics plus voice feedback plus
  persistent help worked, so the Maps-link help is drawn and spoken; Bolt's "Put-That-There" (1980) and Oviatt (1999):
  pointing picks the object, speech says the intent, which is the select-and-ask design (stable ids, not screenshots);
  Cole & Schoar (India, 2,391 micro-entrepreneurs): weekly voice advice alone did not lift sales, so the answer must
  end in an action (the reel), not more information. Never require a Maps link to start.

Shipped from this: one-line hero ("Is hafte kya bechein? Scout se poochho."), Scout as the button with live voice
typing, rotating "Try" shops, Paste link, Maps-link help on request, select-and-ask, Firecrawl's open-web step.

## 7. Three-language transcription test on production (11 Dec, 02:30)

Scout's own voice (Sarvam Bulbul, `/v1/ai/speak`) said 9 sentences; each was sent back through `/v1/ai/transcribe`
(Sarvam Saaras, codemix) clean and with loud pink noise at about speech level. Run from the owner's browser.

| Lang | Said | Clean | Noisy |
|---|---|---|---|
| Hinglish | Meri mithai ki dukaan hai Civil Lines Bareilly mein, is hafte kya promote karun? | right (Devanagari + Latin) | "मिठाई" → "Thai" |
| Hinglish | Ajanta Sweets ke reviews dikhao aur batao kaun ads chala raha hai | right; once "ads" → "Arts" | right |
| Hinglish | Diwali ke liye gift box ka reel bana do, budget pandrah sau rupaye | right, "₹1500" | right |
| Hindi | नमस्ते, मेरी किराने की दुकान कोरमंगला में है | "कोरमंगला" → "Puramangala" | → "परमंगला" |
| Hindi | मेरे आस पास कौन विज्ञापन चला रहा है | right | right |
| Hindi | इस हफ्ते क्या बेचना चाहिए | right | garbled |
| English | Look up Karachi Bakery in Banjara Hills, Hyderabad | right | (rate-limited) |
| English | Who runs ads near my shop? | right | "Puranas, Arts, Nepal Shop." |
| English | Make a twenty second reel for New Year gift boxes | right, "20-second" | (rate-limited) |

- Clean: 9/9 usable; the one miss is a locality name. Noisy: long sentences survive, short ones break.
- Fixed: "Arts/adds" → "ads" and "rail/real" → "reel" in certain contexts (`fixScoutWords`); `autoGainControl` on.
- The test sends audio straight to the API, so the browser's noise suppression (on in Scout's recorder) was not
  applied; a real mic does better than this worst case. Place names remain the risk: Google Maps search usually
  forgives "Puramangala" for Koramangala, but say the shop name first and the area clearly in the demo.
- Public AI is limited to 20 calls a minute per visitor; running 18 in parallel got 429s.
