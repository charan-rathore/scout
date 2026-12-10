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
