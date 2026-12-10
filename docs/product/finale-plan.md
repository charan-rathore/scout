# Finale plan: what we are building by 11 December

The finale is on 13 December. Everything below should work by **Thursday 11 December**, so the last two days are for rehearsal only.
This page says what each piece is, in plain words. Status and owners live in [plan.md §8](../../plan.md#8-backlog).

## The idea in one paragraph

Scout is an AI growth team for a small business. The owner talks to it in Hindi, English or Hinglish. Scout learns the business,
then does the growth work for it: it finds the right customers, calls them, makes the website and the reels, and hands everything
back to the owner to approve. The owner never has to learn marketing software.

## The pieces

### 1. Onboarding knows what kind of business you are

The owner pastes a website or Google Maps link (or talks to Scout, or skips that call). Scout reads the listing and the site and builds the business
profile it already builds today. New: Scout also works out **who the business sells to**:

- **B2C**: sells to people (a café, a salon, a boutique).
- **B2B**: sells to other businesses (a packaging supplier, a wholesale bakery, a cleaning service for offices).
- **Both**: does both (a bakery that also supplies cafés).

Scout pre-selects its best guess and shows why ("Google lists it as a wholesaler"). The owner taps to confirm or change it. Nothing
happens on Scout's guess alone.

### 2. B2B businesses can find their customers

The profile offers **Business calls** ("Find businesses to call") whichever answer they picked, and they can change that answer later, including after setup. The search opens once they say other businesses or both. The owner says or types who they want to reach, for
example *"cafés and bakeries near my warehouse in HSR Layout"*, and how far (5 km by default).

Scout searches Google Maps through Treg (the same search the Gali Report uses) and brings back a shortlist: name, type of business,
rating, address, distance from the owner's own shop, and the business phone number published on Google Maps. Duplicates are removed
and the owner's own business is left out. One search costs about a fifth of a US cent (checked live on 5 December: 100 bakeries in
HSR Layout for $0.0014, each with phone and location).

The owner ticks the businesses they want to contact. Nobody is called unless the owner ticks them.

### 3. The owner approves the pitch

Scout drafts a short, honest pitch from the profile: who is calling, what is on offer (for example a free sample of takeaway boxes),
and who to talk to next. The owner edits it, picks the language, and approves it.

### 4. Scout's voice agent calls them

A separate Bolna voice agent (the "sales caller") makes the calls in the owner's name. A call sounds like this:

> **Scout:** Namaste! Kya main Bonheur Bakehouse se baat kar rahi hoon?
> **Café:** Haan, boliye.
> **Scout:** Main Scout hoon, ek AI assistant. Main Sharma Packaging ki taraf se call kar rahi hoon, jo HSR Layout mein takeaway boxes
> banate hain. Woh aapko free sample bhejna chahte hain. Kya aap interested honge?
> **Café:** Haan, bhej dijiye.
> **Scout:** Bahut badhiya! Sharma Packaging ki team aapse is number par sampark karegi. Dhanyavaad!

Rules every call follows:

- It says up front that it is an AI calling for the owner's business.
- It speaks the language the person answers in (Hindi, English or Hinglish; more languages can be added as separate agents).
- If the person says no, or asks not to be called, it apologises, ends the call, and the number is never called again.
- It never promises prices, delivery dates or anything the owner did not approve. When asked "kya cost hai?", it answers only from the
  prices and terms the owner approved on the pitch (saved on the profile); otherwise it says the team will confirm.
- No calls between 10 pm and 8 am.

Each call ends with a clear result the owner sees in the list: **interested**, **call back later**, **not interested**,
**no answer**, **wrong number** or **do not call**.

**For the finale the calls are simulated.** Placing real promotional AI calls to businesses in India needs telecom registration under
TRAI's September 2026 rules, which we cannot get by the 11th. So:

- Calls to shortlisted businesses are **simulated**: Scout plays the call out on screen and gives a result, clearly labelled
  "Simulated call".
- For the live moment on stage, Scout makes **one real call to a team member's phone**, who plays the café. That number is on an
  allowed list; Scout refuses to dial any other number for real.

### 5. Scout's own sales (same engine)

Scout uses the same search, shortlist and caller to find its own customers: for example cafés in HSR Layout with no website, which
get a free website demo. That is the next step after the B2B flow works.

### 6. The rest of the finale story

- **Gali Report**: one shop compared with the others on its street (built, and on the landing page as "this week's move").
- **Reel**: from the Gali Report's best customer praise. The owner shares it from a share menu (WhatsApp, X, Telegram, copy link, the phone's own share sheet).
- **Scout feed**: the owner can post the reel to Scout's own feed. Each business has a page with its logo and name (its handle is its ID), and anyone can scroll through the reels like a reel feed.
- ~~**Website draft**: a simple site from the confirmed profile.~~ **Dropped from the finale (6 Dec):** it can't be demoed in the 3-minute story and costs model tokens ([direction §8](../direction.md)). It stays in the V2 backlog as V2-SITE-01.
- **Voice everywhere**: the owner can ask for each of these by voice.

## Day by day

| Day | Done by the end of the day | Where it stands (5 Dec, evening) |
|---|---|---|
| Sat 6 Dec | B2B onboarding question (B2C / B2B / both), business search with phone numbers, the sales caller agent on Bolna, simulated calls. CI test fixed. | **Done early** (#121 to #123) |
| Sun 7 Dec | B2B screens: who to find, shortlist, pitch approval, call results. One real call to a team phone. | **Done early** (#122, #129). A real call reached a team phone on 5 Dec; calmer turn-taking and approved answers followed (#130 to #132) |
| Mon 8 Dec | Gali Report on the landing page. Scout's own lead search (cafés without a website). | Gali Report on the landing page **done** (#125). Own lead search **not started** |
| Tue 9 Dec | Reel from the Gali Report, then a share menu (WhatsApp, X, Telegram, copy link). | Reel from the Gali Report (STREET-03, #137) and the WhatsApp link (WA-01, #138) are **merged**. The app now sends the weekly move into the reel (MOVE-02 wiring, built, no PR yet). Share menu (SHARE-01) **not started** |
| Wed 10 Dec | Scout feed: business pages and a swipe-through feed of reels (FEED-01 to FEED-03). Voice commands for the main steps, tested with a real mic (VOICE-02). ~~Website draft~~ dropped. | Feed **not started** |
| Thu 11 Dec | Freeze. Full rehearsal twice (live and recorded backup), screenshots on laptop and phone. Fix only what breaks. | Also run one Gali Report live on Treg for a real shop first (only replay so far) |

## Not real by the 11th, and what we show instead

| Not ready | What the demo shows |
|---|---|
| Real AI sales calls to businesses (needs TRAI telecom registration) | Simulated calls, plus one real call to a team phone |
| Posting to Instagram automatically (needs Meta app review) | Download the reel, or send it on WhatsApp |
| A website for the business (dropped from the finale) | Not shown |
| iPhone and Android apps | The website on a phone |

## What we need from the team

- ~~A team member's phone number for the live call, added to `OUTREACH_TEST_NUMBERS` on the server.~~ Done 5 Dec.
- One real Bengaluru business that agrees to be shown in the demo.
