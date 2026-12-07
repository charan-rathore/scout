# Scout today, the field of finalists, and where to take it (7 Dec 2026, night)

Companion to [direction.md](../direction.md) (decisions) and [2026-12-07-deep-research.md](2026-12-07-deep-research.md) (market evidence). Tags: **[fact]** has a link · **[anecdotal]** is one person, post or video · **[inference]** is our reading · **[open]** is unanswered.

**What this pass covered (01:09 to 01:40 IST):**
- **Scout:** read the whole repository (README, route map, package layout, finale plan, feature map, plan status), opened the live site, and ran the full test suite.
- **The competition:** mapped 198 Round 2 repositories on GitHub and read the closest rivals' READMEs. Read the hackathon's own page and press coverage.
- **Charan's X account:** read full threads with replies, including our own launch thread, the 1.07M-view MRP thread, the Wispr Flow CEO's India thread and a quick-commerce CPM thread.
- **YouTube:** read 4 more Hindi transcripts with comments (a TV9 ground report, Money9, and two shopkeeper-creator channels).
- **New threats and papers:** Meta's free WhatsApp business agent; prior attempts (Dukaan, JioMart); three field experiments.

---

## 1. What Scout is today (code, not the deck)

| Layer | What exists and works | Evidence |
|---|---|---|
| Voice in and out | Hindi, English and Hinglish through the mic, Wispr Flow or a Bolna phone call. Sarvam speech-to-text, the Sarvam-105B model and Bulbul voice, with offline fallbacks. Shows an "I heard…" line before it spends anything | plan §1; `apps/web/src/lib/voice.ts`, `packages/compiler` |
| Understanding | A model proposes a plan and fixed rules check it (Benchmark A, Hindi number words, Indian amount grouping) | `packages/compiler` |
| Research | Treg queries of Meta Ad Library, Reddit, Amazon.in and Google Maps, priced before each run, cached, with a daily spend cap. Every finding tagged observed, pattern or hypothesis, each with a source | `packages/research` |
| Rewind | Every revision is kept, only what changed is re-run, and restoring an old version is free. Benchmark D: 2 calls instead of 3 | `packages/rewind` |
| Shop intelligence | **Gali Report** (one shop against its street, from Google reviews and Maps) and the **weekly move** (fixed rules over customer praise, complaints and a dated occasion calendar) | `packages/onboarding/src/street.ts`, `move.ts`, `occasions.ts` |
| Calls | Bolna onboarding interview and a B2B sales caller: simulated calls, plus one real call to a team phone | `apps/api/src/interview.ts`, `outreach.ts` |
| Creative | Storyboard (claims it can't back are dropped), Gemini stills or Voyager (merged in #140, no key yet), Bulbul voice-over, FFmpeg 9:16 reel | `packages/creative`, `apps/api/src/render*.ts` |
| WhatsApp | **Hand-off only.** A `wa.me` link opens the owner's WhatsApp with a reel link; Scout sends nothing itself and uses no Business API | `apps/web/src/lib/whatsapp.ts` |
| Quality | 45 API routes, 60 test files, 627 tests. One test failed between 10 pm and 8 am IST because it read the real clock; **fixed in this PR** | `pnpm test` |

**What the code says Scout is [inference]:** a voice-first *creative research and reel* engine for sellers and marketers. The live site sells "Just talk. Get a reel that sells", with examples of a block-print seller, a café and a skincare marketer.

**Gaps against the kirana direction [fact, from the code]:**
- **No `kirana` or `grocery` vertical.** `Vertical` is bakery, mithai, café, restaurant, salon, boutique or other.
- No customer list, no opt-in record.
- No WhatsApp Cloud API, inbound or outbound.
- No order or attribution model.
- No "what's in stock today" list.

**The clearest outside signal:** a reply on our own launch thread from someone whose father runs a kirana: *"Correct me if I'm mistaken, the end goal is a reel?"* ([X](https://x.com/huesofbanter/status/2129050723241574790)) **[anecdotal]**. A kirana doesn't need a reel. It needs customers back.

**Assets that carry straight into the new direction:** voice in and out in Hindi; the compiler; Rewind and voice memory ("changing your mind is free"); the weekly-move rules; the occasion calendar; Bolna; the hand-off; the evidence receipts.

---

## 2. The field: about 1,000 finalist teams, mostly building ledgers

- **The scale:**
  - India Runs on Voice drew **30,000+ participants** ([X post by a finalist](https://x.com/amanmaqsood)) **[anecdotal]**.
  - The **top 1,000 teams** go to the finale on 13 Dec at Scaler's Bengaluru campus ([The Wire/PTI](https://m.thewire.in/article/ptiprnews/scaler-and-wispr-flow-launch-india-runs-on-voice-a-nationwide-hackathon-to-build-voice-first-solutions-for-bharat)).
  - The press calls it a 24-hour finale; the official page only says "build and demo in person, in front of Wispr leadership, AI founders and investors" **[open: is there a fresh build task on the day?]**.
  - The prize pool is ₹30 lakh across **15 teams** (1st ₹7 lakh), and investors Nexus and Together Fund attend ([official page](https://hackos.scaler.com/wispr/), [The Week](https://www.theweek.in/wire-updates/business/2026/11/18/scaler-and-wispr-flow-launch-india-runs-on-voice-a-nationwide-hackathon-to-build-voice-first-solutions-for-bharat.html)).
  - **Together Fund is now a Wispr Flow investor** ([Inc42](https://inc42.com/buzz/peak-xv-partners-together-fund-join-voice-ai-unicorn-wispr-flows-cap-table/)).
- **The organisers seeded the ledger idea.** The official page's example for the small-business track is literally "Voice bookkeeping for shopkeepers → unlocks digital tools for India's kirana stores" ([official page](https://hackos.scaler.com/wispr/)) **[fact]**.
- **What 198 Round 2 repositories show** (a GitHub search for Build for Bharat, Wispr and Scaler names created after 15 Nov; list in [competition/round2-repos-2026-12-07.txt](competition/round2-repos-2026-12-07.txt)) **[fact, our count]**:
  - 78 are small-business entries.
  - Of those, **at least 33 are ledgers, khata, billing, inventory or bookkeeping tools.** There are about 20 repos named "DukaanVoice", plus VoiceKhata, BolKhata, HisaabBol, Udhaar Vaani, BOLI and Saritabao. Many more have no description.
  - The few customer-facing entries: an artisan listing writer (Karigar AI), a Hindi-to-English supplier-negotiation assistant styled like WhatsApp (Vyapar Voice), a field-sales companion, a sales-call coach, a supermarket voice shopper.
  - **None we found makes the shop's own customers come back.**
  - Caveat: this is a search sample, not the finalist list.
- **The bar a finalist sets:** Haq-Saathi, a finalist in another track, has a live link, a 2:58 demo, 14 languages, read-back of every field, document photos, a metrics page and a research angle ([GitHub](https://github.com/lazyKid64/Haq-Saathi)). **Polish is table stakes; the idea has to separate us.**
- **[Inference]** If ~1,000 teams present and most small-business teams show a ledger, a judge will see "count money" dozens of times. "Make money", shown with a customer's phone receiving a message and replying with an order, is the contrast we want.

---

## 3. The threat we hadn't priced in: Meta's free WhatsApp agent

- **Business AI on WhatsApp** (India, from 7 May 2026) answers customers around the clock, recommends products, captures leads, books appointments and helps close sales, "in all native languages in India". UPI payments in chat are coming soon ([Meta](https://about.fb.com/news/2026/05/introducing-business-ai-on-whatsapp-for-small-businesses-in-india/)) **[fact]**.
- **Meta Business Agent** (India, 7 July 2026):
  - Free for now, set up in minutes, in the business's tone and the customer's language.
  - Gives the owner a **morning summary of chats missed overnight**.
  - Market research and competitive insights are planned.
  - Paid tiers come later ([WhatsApp Business blog](https://whatsappbusiness.com/hi/blog/introducing-meta-business-agent-ai/), [Zee News](https://zeenews.india.com/technology/whatsapp-just-got-smarter-meta-launches-ai-business-agent-in-india-here-s-how-it-works-3059886.html)) **[fact]**.
- **What it doesn't do (as published):** decide what to tell which customers, or send anything proactively. It answers only inbound chats, and it works from the business's **catalogue**.
- **Why the catalogue matters for a kirana:** in the Flourish survey, 89% of kiranas stock 500+ items and 40% stock 1,000+ ([PDF](https://flourishventures.com/wp-content/uploads/2023/04/FV-16245-DCS-Downloadable-India-FINAL-2022-10-26.pdf)). Nobody keeps a 1,000-item catalogue current by hand **[inference]**.

**Consequence [inference]:**
- **"Scout answers your customers at 11 pm" is no longer a differentiator.** Meta gives that away free inside the app the owner already has.
- Scout should stand on the **owner's side**:
  - It hears the owner (what came in today, what to push).
  - It decides who should hear about it (from the shop's own WhatsApp signals).
  - It writes the message politely in each customer's language.
  - It sends only after "haan", and counts the orders that come back.
- Inbound chat can stay with the owner and Meta's agent. Scout handles replies to its *own* messages.

---

## 4. Why earlier attempts at "kirana + WhatsApp" didn't stick (root causes)

| Attempt | What happened | Lesson for Scout |
|---|---|---|
| **Dukaan** (2020): an online store for any shop in 30 seconds, shared on WhatsApp; millions of merchants signed up ([YourStory](https://yourstory.com/2021/06/product-roadmap-ecommerce-enablement-platform-saas-startup-dukaan/amp)) | It pivoted "after failing to establish a product-market fit in kirana tech" ([Inc42](https://inc42.com/features/instamojo-pivot-payments-to-shopify-challenger-ecommerce)) **[fact, one line in a feature]** | A link to a store doesn't bring customers; regulars already know the shop. **Don't build a storefront.** |
| **JioMart × WhatsApp** (2020): customers ordered from JioMart's number; nearby kiranas fulfilled; pickup only at first ([TechRadar](https://www.techradar.com/news/over-1200-kirana-stores-join-hands-with-jiomart-facebook-pilot-program), [Business Insider](https://www.businessinsider.in/business/ecommerce/news/jiomart-is-neither-delivering-orders-to-your-doorstep-nor-cancelling-orders/articleshow/75408052.cms)) | Partner kiranas stopped placing orders for lack of delivery staff (via Mint, [summary](https://www.passionateinmarketing.com/?p=364014)) **[anecdotal]**. The customer relationship belonged to JioMart, not the shop | **The shop's own number, name and voice.** Scout never puts its brand between the shop and its customer |
| **Vyapar** ships "WhatsApp marketing" with greetings and promotions ([Vyapar](https://vyaparapp.in/guides/how-to-share-greetings-and-promotional-messages-in-vyapar)) | Blasting is already free in ledger apps | **Sending isn't the gap; deciding what to send to whom is** |
| **SMS business training** for 4,700 Kenyan micro-entrepreneurs (randomised) | No lasting effect on outcomes, though owners would pay a little for it ([CEGA](https://cega.berkeley.edu/article/short-messages-fall-short-for-micro-entrepreneurs-experimental-evidence-from-kenya/)) **[fact]** | Advice alone doesn't change what a shop does. **Scout does the work** and asks only for "haan" |
| **Free card terminals** for Mexican shops | Only 12% still used them after 6 months. Installation help took adoption to about two-thirds; helping shops promote it to customers added 13 points ([Stanford GSB](https://www.gsb.stanford.edu/index%2ephp/node/630008)) **[fact]** | **Onboarding is the product:** Scout's 3-minute Bolna call sets the shop up. Show the customer the benefit, not just the owner |

---

## 5. Deeper root causes found this pass

1. **Why kiranas charge MRP: the margin structure.**
   - Retailers earn about 8–12% and distributors 3–5% ([Business Standard](https://www.business-standard.com/industry/news/fmcg-distributors-rally-to-defend-turf-against-online-competitors-125011200488_1.html)) **[fact]**.
   - Platforms buy direct from the maker. Replies under the 1.07M-view face-wash post spell out the chain: maker → C&F agent → distributor → kirana ([X thread](https://x.com/umedpratapsingh/status/1848969563712684107)) **[anecdotal]**.
   - So on high-MRP personal care the kirana **can't** match. On staples it often beats the apps:
     - Surf Excel 5 kg at ₹530 vs ₹545 on Amazon and ₹576 at DMart (a reply on the same thread) **[anecdotal]**.
     - Oil and rice cheaper than Blinkit on camera (Ravi Kirana Business) **[anecdotal]**.
   - One reply reframes MRP as **"interest on udhaar"** **[anecdotal]**.
   - **So:** the price card must pick staples and fresh items, never cosmetics, and say so honestly.
2. **The money is share of wallet, not new customers.**
   - A shopkeeper-education video describes customers who buy milk at the shop and toothpaste elsewhere, and monthly lists the shop can't fill ([YouTube, 242K views](https://www.youtube.com/watch?v=1AhmKum2iuA)) **[anecdotal]**.
   - A shopkeeper-creator's five levers: polite behaviour, a visible display, quality, fair rates, never running out ([YouTube](https://www.youtube.com/watch?v=OC-xlx_mp-Y)) **[anecdotal]**.
   - **So [inference]:** Scout digitises the levers owners already believe in:
     - Polite messages (behaviour).
     - A "what's in today" message (display, on the phone).
     - The price card (fair rates).
     - "7 people asked for paneer" (availability).
     - Completing the monthly list (share of wallet).
3. **Why the shop should own the channel: brands pay a fortune elsewhere.**
   - A D2C operator: quick-commerce CPMs can exceed ₹1,000, and "the best arbitrage is to just be in your kirana store owner's WhatsApp broadcast… or responds to your messages at 9PM for suggesting replacements for what is inevitably OOS" ([X](https://x.com/upamanyuacharya/status/1903116060204863766)) **[anecdotal, practitioner]**.
   - Brand margins on quick commerce have fallen to kirana level (deep research §2).
   - **So [inference]:** a later business model is **brand-funded offers** that the owner chooses to send to opted-in regulars, labelled as offers, at a fraction of quick-commerce CPM. The shop keeps the relationship.
4. **Customers are switching back on quality, not only price.**
   - An Oct 2026 post: dented cans and dirty milk packets from Blinkit, so now "search on map, text on WhatsApp", with better prices and quality, "it just doesn't come in 10 minutes… I also don't need it in 10 minutes" ([X](https://x.com/vivekshukla/status/2107138206236123278)) **[anecdotal]**.
   - Replies go both ways; one cites expired chocolate sold at a kirana. **So:** freshness and expiry honesty belong in Scout's messages.
5. **Writing to customers has a social cost.**
   - Wispr Flow's CEO: Indian users pay a *cognitive* cost (three mental translations), a *social* cost ("one typo… and people make assumptions about you") and a *technical* cost. Voice removes all three ([X thread](https://x.com/tankots/status/2040992895637811286)) **[fact: his post]**.
   - **So [inference]:** for a shopkeeper the social cost is real. A broadcast with a typo, or a curt line, reads as the "attitude" customers complain about. Scout turns the owner's spoken intent into a polite, correct message in each customer's language. *This is the Wispr thesis applied to commerce.*
6. **WhatsApp sellers feel the advanced tools aren't for them.**
   - CHI 2025 interviews with 14 home-based sellers: "some of the new tools might be designed more for bigger companies"; "Why will companies… make anything for us?"; "I need WhatsApp to stay simple."
   - Changes such as forwarding limits broke their sales overnight ([arXiv](https://arxiv.org/html/2502.10913v1)) **[fact]**.
   - **So:** no new app to learn. Voice on the phone they have; Scout adapts to WhatsApp's rules, not the owner.

---

## 6. Where to take Scout (proposal for Charan and Harsh)

**Position.** *Everyone helps the kirana count money. Scout helps it make money.* The shop speaks; Scout makes sure the right customers hear it.

**What Scout is (one line):**
- A voice-first growth agent for a neighbourhood shop.
- The owner tells it what's in, what's fresh and what to push.
- Scout picks who should hear about it from the shop's own WhatsApp, writes it politely in their language, sends on "haan", and shows the orders that came back.

**What changes from today:**

| Keep | Change | Drop for the finale |
|---|---|---|
| Voice in and out, compiler, Rewind ("going back is free"), weekly-move rules, occasion calendar, Bolna onboarding, evidence receipts | Add a `kirana` vertical. "This week's move" picks **people + message** (who asked, who is overdue, who buys this), not only a reel hook. Add the **"aaj kya aaya"** list by voice. Add customers with opt-in and **orders with attribution** | Ad Library and Reddit research for kiranas (keep it for discovery shops); a B2B caller in the main story; the reel as the end goal (it becomes an optional Status post for the sweets side) |

**The 3-minute demo (two phones and the laptop; every number labelled real or demo):**
1. **0:00 · The contrast.** One slide: "Most teams here help a shop count money. We help it make money." Then straight to the product.
2. **0:15 · Morning, owner's voice:** "Paneer aa gaya, 420 kilo. Jalebi 5 baje. Diwali boxes 499 mein." Scout shows today's list and the "I heard…" line.
3. **0:40 · Scout decides:** "7 log paneer pooch chuke hain. 12 regular 3 hafte se nahi aaye. Inhe bataun?" Each is a card with its reason (who asked when; last order date).
4. **1:10 · Owner:** "Haan, paneer walon ko bhej do, aur regulars ko bhi." Scout shows each polite Hindi or English message, sends it, offers a 10-minute undo.
5. **1:30 · The customer's phone (real) buzzes:** "Namaste Kamla ji, Sharma Store mein aaj taaza paneer aaya hai…" She replies by voice: "do kilo bhej dena". Scout turns the reply into an order card for the owner.
6. **2:00 · Evening, Scout speaks:** "Aaj Scout ke messages se 9 order, ₹3,140. Paneer khatam." It also shows what it will try tomorrow and what it won't do (no messages to anyone who hasn't opted in).
7. **2:30 · Why us:**
   - Meta answers chats; Scout works for the owner.
   - The shop's own number and voice, so nobody stands between the shop and its customers.
   - Measured orders, with a holdout group.
   - Then the line again.

**Things to keep honest:**
- The demo shop's customers are team phones until a real shop opts in.
- "Real" appears only on numbers from a logged real run.
- Do not claim Meta's agent can't do something it may add later. Say what it does *today*.

---

## 7. Open questions this pass raised

- **[open]** Is the 13 Dec finale a fresh 24-hour build on a new prompt, or a demo of what we have? Ask on Discord. If it's a build, prepare small modules we can recombine.
- **[open]** Can our demo number use WhatsApp Coexistence alongside Meta's Business AI? If not, the demo uses Meta's test number with team phones, as planned (WA-02).
- **[open]** Which real shop opts in before 11 Dec? One real order beats every slide.
