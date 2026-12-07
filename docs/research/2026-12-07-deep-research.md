# Deep research, 7 Dec 2026: why the shop loses, what makes it money, and how Scout's voice should work

Companion to [direction.md](../direction.md) (the one doc every agent reads first). This file holds the evidence; direction.md holds the decisions.

**Tags:** **[fact]** has a link · **[anecdotal]** is one person, one video or one post · **[inference]** is our reading · **[open]** is unanswered.

**Method.** Each source was opened and its numbers checked, not taken from a summary:
- 8 consulting and industry reports, including every source in Charan's strategy doc.
- 3 news and analysis pieces on how quick-commerce economics changed in 2026.
- 4 YouTube videos, read as full transcripts plus their top comments: a TV9 Bharatvarsh ground report (474K views), a Money9 analysis from 6 Dec 2026, a shopkeeper-creator's price comparison and an India Today report.
- 12 X searches from Charan's account.
- Docs for the Wispr Flow API and four open-source model families.
- Reddit stays blocked in the browser pane, and signing in doesn't change that.

---

## 1. The thesis in one paragraph

A kirana doesn't lose because it's worse. It loses because it can't be reached and can't be heard:
- It is shut, or busy, at the moment the customer wants something.
- Its real advantages never reach the customer's phone: a lower price on staples, credit, the owner knowing your usual, the freshness you can check.
- Quick commerce spends on screens to build mental availability. The kirana has only its counter.

Scout gives the shop a voice on the phone its customers already use. It answers every customer at any hour. It tells the owner who asked for what. With the owner's spoken "haan", it sends one useful, honest message to the people who'll care. It then counts the orders that came back.

**Everyone helps the kirana count money. Scout helps it make money.**

---

## 2. Why now: the economics turned in December 2026

| Signal | Evidence | So what |
|---|---|---|
| Quick-commerce discounts are falling | Jefferies (Sep 2026): discounts around 15%; Zepto raised the free-delivery minimum from ₹99 to ₹199; Blinkit and Instamart held at 14–16% since March ([Trak.in](https://trak.in/stories/discounts-vanish-from-q-commerce-apps-as-focus-is-on-profits-now/)) **[fact]** | The price gap that pulled customers away is narrowing |
| Brands no longer earn more on quick commerce | Parle: biscuit margin there used to be 1.5–1.6x general trade, and channel profitability is now down 20%; AWL's CEO lists promotions, search, fill rate and ad bids as new costs; ad rates up 10–15% ([Startupfeed, Nov 2026](https://startupfeed.in/?p=14623)) **[fact]** | FMCG brands have a reason to fund kirana demand again (see the launch plan) |
| Speed matters less to festive shoppers | Diwali 2026: 71% of quick-commerce users want better value and 65% product quality; only 22% care about fast delivery ([Business Today, 27 Oct 2026](https://www.businesstoday.in/india/story/the-10-minute-delivery-promise-is-losing-its-charm-heres-what-diwali-shoppers-actually-want-563864-2026-10-27)) **[fact]** | Trust and quality are kirana strengths, and festivals are our demo moment |
| A TV analyst calls it a window | Money9 (6 Dec 2026): discounts down from about 22.5% (Nov 2025) to about 16% (Nov 2026); fees rising; "the trust-based kirana relationship can come back" ([YouTube](https://www.youtube.com/watch?v=R2NIquYn0oQ)) **[anecdotal]**: one analyst's reading, though the figures agree with Jefferies | The window is real but open only to shops that can be reached |
| **Against us** | NielsenIQ: traditional-trade value fell 4.2% and volume 6% in Apr–Jun 2026, while e-commerce value grew 57.7% ([Outlook Business](https://www.outlookbusiness.com/news/fmcg-slowdown-is-splitting-indias-consumer-basket)). UBS saw discounts rise again from Nov 2025 to Jan 2026 ([Open](https://openthemagazine.com/business/why-quick-commerce-margins-are-slipping-further-for-swiggy-and-blinkit)) **[fact]** | The pressure hasn't gone away; discounting comes in waves. Don't promise that quick commerce is retreating |
| The size of the remaining base | Redseer: kiranas held about 91% of grocery in 2025 and are expected to keep about 86% by 2030. Bain (2026): e-grocery is about 1.5% of all grocery and 6–7% in metros; two-thirds of chat and social-media users haven't shopped online yet ([Bain](https://www.bain.com/insights/how-india-shops-online-2026/)) **[fact]** | The prize is the trade that is still offline, reached through chat |
| Quick commerce mostly takes share from other channels | Kearney: only 6–8% of quick-commerce sales are truly new; most comes from modern trade and e-commerce, then kiranas. Typical discounts are 13–18% in supermarkets and e-commerce, 6–9% in quick commerce, 2–5% in kiranas ([summary](https://www.indiabusinesstrade.in/?p=5254)) **[fact]** | The kirana can't win on discount. It has to win on relationship and reach |

---

## 3. The eight sources in the strategy doc, checked

| Source | What it actually says | Verdict |
|---|---|---|
| Flourish Ventures + 60 Decibels, *India Spotlight* (2022) | Surveyed 200 kiranas in 15 states and 198 customers in 4 cities:<br>• 92% of customers plan to shop as much or more; 86% buy at least weekly, 30% daily.<br>• Why customers pick the shop: location 86%, quality and variety 51%, a long-standing relationship 42%.<br>• 33% use store credit.<br>• Owners: 26% find new tools hard to learn and 16% cite cost.<br>• Quotes: *"I am busy serving customers and so I don't have time to learn about new online tools"*; *"I would be more likely to use these apps if I had help understanding them"*; *"Identifying and anticipating the needs of customers is very difficult."* ([PDF](https://flourishventures.com/wp-content/uploads/2023/04/FV-16245-DCS-Downloadable-India-FINAL-2022-10-26.pdf), [press](https://www.lokmattimes.com/business/retails-digitization-boom-is-not-leaving-kirana-stores-behind/amp)) | **Confirmed.** Correction to our personas: 83% of the owners surveyed were **under 40**, and 70% had run their store for 5+ years. The sample came through a B2B app, so it skews younger. Our "Rakesh ji, 45–55" persona needs a younger variant: **the son or nephew who now runs the counter** |
| McKinsey, *The state of grocery retail in India* (Jan 2022) | Surveyed about 1,000 consumers. Counts 12 million retail outlets and 1 million wholesalers. 93% tried a new way of shopping during COVID; 68% shop for groceries across channels ([McKinsey](https://www.mckinsey.com/industries/retail/our-insights/the-state-of-grocery-retail-in-india)) | **Confirmed**, but dated (2022). Use it for the omnichannel habit, not current shares |
| Bain + Meta, *Win with Conversations* | 650M+ Indians on social and messaging apps; about 200M shop online ([WhatsApp Business](https://business.whatsapp.com/resources/resource-library/win-with-conversations-bain-india)) | **Confirmed** |
| India SME Forum survey (2025) | 1,010 MSMEs: 67% struggle to keep customers, 65% to win new ones; 60% use WhatsApp Business for engagement, promotions and sales ([BestMediaInfo](https://bestmediainfo.com/insights/msmes-warn-of-ad-targeting-risks-amid-evolving-data-regulations-study-8847049), [press](https://businessnewsthisweek.com/business/overregulation-of-data-risks-msme-success-india-sme-forum/)) | **Confirmed.** The "Ipsos" partner named in the strategy doc isn't in the coverage we found **[open]**. Cite it as "India SME Forum survey" |
| Primus Partners + Broadband India Forum (2024–25) | 1,000+ MSMEs and startups:<br>• 69% already use digital ads and 27% plan to within 3 years.<br>• 49% pick an ad platform for return on investment, 47% for geographic reach ([MediaNews4U](https://www.medianews4u.com/69-of-smbs-in-india-already-use-digital-advertising-and-another-27-plan-to-adopt-it-within-three-years-primus-partners/), [BW](https://bwmarketingworld.com/article/indias-online-ad-market-to-hit-rs-62045-cr-by-2025-report-542024)) | **Confirmed.** Caveat: the sample is SMBs and startups that already advertise, not kiranas |
| Zoho Indian Retailer Survey (Jun 2025) | 2,700+ MSMEs: 72% call social media their main customer touchpoint (search 67%, marketplaces 60%); 71% say customers shop in person to touch and see products ([Zoho](https://prezohoweb.zoho.com/news/micro-and-small-indian-retailers-to-invest-in-ai-and-ml-to-stay-competitive-zoho-survey.html)) | **Confirmed** |
| McKinsey, *The Great Unbundling* (2026) | Of 1,000+ MSMEs, 53% favour direct channels, including WhatsApp groups | **Confirmed** (in the 6 Dec doc) |
| WEF + IndiaAI + BCG X, *Transforming Small Businesses: An AI Playbook for India's MSMEs* (Aug 2025) | About 63M MSMEs, over 99% of them micro; $490–685B of potential value.<br>• Framework: "IMPACT AI" with three pillars, Awareness, Action and Recognition.<br>• Barriers: owners believe AI is built and priced for big firms, can't afford to experiment, and lack support to implement.<br>• For micro firms (p. 12): AI social-media tools for ads and posting times, WhatsApp bots for orders and stock checks, and **voice commands in local languages**.<br>• Owners want to see value before investing; free or low-cost tools first build trust.<br>• **Kiranas are not discussed** ([PDF](https://psa.gov.in/CMS/web/sites/default/files/publication/WEF_Transforming_Small_Businesses_2025.pdf)) | **Confirmed.** Here a government-backed playbook names Scout's three ingredients (WhatsApp orders, AI posts, local-language voice) as the right micro-firm use cases, and leaves the kirana unaddressed |

---

## 4. How big brands market vs. how a local shop must market

The marketing science that drives brand spending, from the Ehrenberg-Bass Institute:
- Brands grow by **penetration**, reaching more category buyers, not mainly by deepening loyalty.
- They do it through **mental availability** (coming to mind in buying situations) and **physical availability** (being easy to find and buy) ([LinkedIn B2B Institute](https://business.linkedin.com/content/dam/me/business/en-us/marketing-solutions/resources/pdfs/b2b-introduction.pdf)).
- Mental availability is built on **category entry points**: the cues, such as time, place, occasion and need, that make someone think of buying ([Romaniuk](https://business.linkedin.com/it/it/advertise/resources/b2b-institute/cep-in-b2b)).
- Small brands lose twice, with fewer buyers who also buy a little less often (double jeopardy). Customers of the local café also go to Starbucks, but not the other way round (duplication of purchase) ([Ehrenberg-Bass](https://marketingscience.info/small-but-mighty-tiny-brand-advertising-strategies)).

**The same laws, applied to one shop with no media budget [inference]:**

| | A national brand | One kirana or sweet shop |
|---|---|---|
| Who it must reach | Every category buyer in India | The 300–2,000 households in walking or delivery range, most of whom have already been in |
| Physical availability | Distribution in 1M outlets, quick-commerce shelf rank | **Being reachable**: open hours, answering WhatsApp, delivering. *This is where the shop loses most (§6, root-cause analysis A)* |
| Mental availability | TV, display and CTV ads, influencers, retail media | Coming to mind at the household's buying moments: "guests came over", "11 pm, out of milk", "Diwali gifts", "monthly ration", "fresh jalebi at 5 pm" |
| Media | Paid; India's online ad spend was projected at about ₹62,045 crore for FY25 (Primus) | **Owned only**: its WhatsApp contacts, Status, the counter, word of mouth. Food is bought on trust: a neighbour's word beats a celebrity's ([X, @kmr_dilip](https://x.com/kmr_dilip/status/1896790461412413593) **[anecdotal]**) |
| Differentiation | Distinctive assets (logo, jingle) | Things a dark store can't copy: credit, the owner knowing your usual, checking freshness, fixing a problem face to face, festival specialities |
| Measurement | Marketing-mix models, brand lift | One question: **did that message bring orders back?** |
| Growth lever | Acquisition | **Retention, reactivation, and penetration within the catchment.** Regulars dominate local revenue. In the US, Square's 2026 Local Economy Report found regulars spend about 6x more per year than one-off customers ([Square](https://squareup.com/us/en/the-bottom-line/reaching-customers/turn-customers-into-regulars), US data) **[fact]**. In India, 67% of MSMEs say retaining customers is hard (ISF) |

**What this means for Scout [inference]:**
1. Don't sell the shop "ads". Sell it **reach and memory inside its own catchment** at near-zero cost.
2. A 24-hour WhatsApp answer *is* physical availability.
3. One timely message at a buying moment *is* mental availability.
4. Measure orders, not views.

---

## 5. What shopkeepers and customers actually say (ground voices)

### 5.1 TV9 Bharatvarsh ground report, Laxmi Nagar, Delhi (474K views) **[anecdotal, but on camera]**
[Watch](https://www.youtube.com/watch?v=Oxy0pmadPFU)
- **Ravi, a kirana owner for 20+ years:** customers now order even a single packet of milk online. Earnings are down by about 30%. When he asks why, they say they don't want to come out in the sun when it can be delivered home. Today his shop holds less stock. *It's convenience, not price.*
- **A wholesaler:** "In these four months I've heard of at least 40 shopkeepers who have wound up" in nearby lanes. He has had to start retailing himself.
- **A 65-gaj shop owner:** sales fell from 50–60 thousand to 15–20 thousand (the period isn't stated). He is weighing renting the shop out and taking a job.
- **A Tata Consumer sales representative:** her weekly sales in that market fell from ₹2.5–3 lakh to "not even 500".
- **An owner who refuses UPI:** "the payment gets stuck in between; a customer stands there for an hour." *A reliability failure becomes a refusal to adopt.*
- **A customer couple:** they have driven from Mayur Vihar to this shop for 15 years "because we can check everything here. Online, what they show isn't what comes."
- **An older customer:** she comes in person even though her daughter, a lawyer, orders online.
- **A trader on Diwali:** "I used to buy things I didn't need from the people on the street. Now it comes home, and that chain is broken."
- **Top comments (customer side):** "They made MRP the default price and treat customers with arrogance" (197 likes); "If you won't take online payment, the customers you have left won't come either" (165); "Online lets you return things; shopkeepers turn away once they've taken your money" (144).

### 5.2 A shopkeeper-creator compares prices ([Ravi Kirana Business](https://www.youtube.com/watch?v=zZ2U9bWHcaU), 70K views) **[anecdotal]**
- He sells Fortune mustard oil (1 L) at ₹190; that day Blinkit charged ₹196 for 910 ml and Zepto ₹207 for 1 L. He sells India Gate rice (1 kg) at ₹125; Blinkit charged ₹132.
- **His own words: "These things never reach the customer. How would we reach them? We're just shopkeepers."**
- His fix: tell your area's customers your prices, and remind them you give credit.
- Comments push back: shops charge MRP and have rude staff; online is about convenience and choice, "not just price".

**Price perception is split by category [inference, from these two sources plus X]:**
- On staples, the kirana is often *cheaper* but nobody knows.
- On personal care and discretionary items, it often charges MRP and is *dearer*. The most-viewed example: a face wash with an MRP of ₹269 sold for 161 on Amazon, 207 on Instamart, 229 at a supermarket and 269 at the kirana ([X, 1.07M views](https://x.com/umedpratapsingh/status/1848969563712684107)).
- The top reply (2.2K likes): "Amazon won't give you a month's goods on credit when you're broke, but kirana bhaiya will, out of friendship" ([X](https://x.com/Chulbulpanda420/status/1849022468075167910)).

### 5.3 Other voices
- **A customer's guilt:** a customer got a ₹60 Tide packet for ₹1 on Blinkit and asked how a neighbourhood store could ever compete ([X](https://x.com/HeyItsMegha/status/2115395887635828797), 61K views).
- **Support for the shop:** a Hindi post asking people to support the mohalla shop drew 2K likes and 646 reposts ([X](https://x.com/cuteshivi77/status/2097522138928521410)).
- **The shop as a trusted channel:** "The shops didn't change. What flowed through them did": HUL's trucks, PCO booths turned recharge shops, typists turned e-filers ([X, @law_ninja](https://x.com/law_ninja/status/2040101418590425256)). *The trust is the asset; the product can change.*
- **The Wispr Flow founder on Indian voice:** Tanay Kothari (@tankots) wrote that in India one word, "ajao", carries the whole request through shared context and tone, and that Flow is being built for that mindset ([X](https://x.com/tankots/status/2038458701627981972)). *The kirana is the original "ajao" relationship: "wahi bhej do" (send the usual) is a complete order.*
- **A competitor that only counts:** YC-backed "Kirana AI" builds back-office management with camera theft detection and stock alerts ([X](https://x.com/ycombinator/status/1926322300040982636)). It counts money; it doesn't make it.

---

## 6. Root-cause analyses (5 whys)

### A. Why does the shop lose the 11 pm milk order?
1. The customer opened an app instead of messaging the shop.
2. Because last time the shop didn't answer, or answered late, and she didn't know the price.
3. Because the owner can't watch WhatsApp while serving the counter (a UX case study of WhatsApp Business found counter customers take priority, so online orders get missed: [Medium](https://medium.com/@revanthsm/whatsapp-business-case-study-a-ux-research-6b844b35dfa7) **[anecdotal]**), and the shop is shut at night.
4. Because nobody else in the family can answer for him, and the shop has no "voice" when he's busy.
5. **Root cause:** the shop has **no availability outside the owner's attention**. **Scout's job:** answer as the shop, in its tone, with prices from the owner's list, and queue the order for morning. *Physical availability on the phone.*

### B. Why is the shop seen as pricier even when it's cheaper?
1. Customers believe apps are cheaper.
2. Because apps advertise discounts every day, while the shop says nothing.
3. Because the shop has no channel except the counter, and it charges MRP on some lines.
4. Because owners don't know which items beat the apps and have no habit of telling customers.
5. **Root cause:** **an information gap, not a price gap.** **Scout's job:** a weekly "price card" of the few staples where the owner's own price beats what *he checked* on an app, sent only to opted-in regulars, never with an invented comparison. Credit and exchange rules are stated plainly.

### C. Why don't owners market?
1. They don't post or send anything.
2. Because it takes time, and they don't know what to say (time 42%, know-how 30%, budget 5%, Navi Mumbai study) **[fact]**.
3. Because generic tools ask them to "make a post", which is a blank page.
4. Because nobody tells them *what* to sell *to whom* this week.
5. **Root cause:** **decision cost, not tool cost.** **Scout's job:** propose one move from the shop's own WhatsApp signals ("5 people asked for paneer") that the owner approves with one word.

### D. Why do customers drift even from a shop they trust?
1. They go to an app or a supermarket.
2. Because of convenience (12-hour office days), returns and attitude (top comments on three videos).
3. Because the shop's service depends on one tired person's mood and hours.
4. Because the relationship is invisible between visits: no reminder, no thank-you, no "your usual is ready".
5. **Root cause:** **the relationship has no channel between visits.** **Scout's job:** polite messages by default; the usual order remembered; "do packet bhej doon?"; a thank-you and a review ask after delivery. *Attitude is designed out of the messages.*

### E. Why do owners reject tools (even UPI)?
1. "Payment gets stuck; the customer waits an hour."
2. One failure at the counter in front of customers costs face.
3. Tools fail in public; the owner pays the social cost.
4. **Root cause:** **any visible failure kills adoption.** **Scout's rules:**
   - Nothing reaches a customer without the owner's "haan".
   - A 10-minute undo.
   - Replies never block the counter.
   - On any failure, fall back to a draft for the owner to forward.

---

## 7. Voice that knows the shop: personalisation design

### 7.1 Wispr Flow, used properly (verified from the docs)
The Flow API ([docs](https://api-docs.wisprflow.ai/llms.txt)) offers two ways in:
- **WebSocket** (recommended, lower latency) or REST.
- **Client-side access tokens** (recommended) or a server-side API key.
- A **Warm Up API** to cut first-word latency.

Request fields ([request schema](https://api-docs.wisprflow.ai/request_schema.md)):
- `audio`: 16 kHz WAV, base64, up to 25 MB or 6 minutes.
- `language`: ISO codes; one code forces the language, omitting it auto-detects less accurately.
- `context`:
  - `app` (name; type email, ai or other)
  - `dictionary_context` (uncommon words)
  - `user_first_name` and `user_last_name`
  - `textbox_contents`
  - `content_text`
  - `conversation` (id, participants, chronological messages)

Billing is by usage tokens through the developer platform.

**How Scout uses it (for the owner's side, in the web app):**
- **Auto-on:** when the Scout app opens, warm Flow up and fetch a client token, so the mic is live and the first word isn't lost. One tap or hotkey starts and stops.
- **`dictionary_context`:** the shop's own product names (from its catalogue and past orders), customer names from the WhatsApp contacts that opted in, and local item names ("kaju katli", "Amul Taaza", "do packet"). This is what makes "Kamla ji ko wahi bhej do" transcribe correctly.
- **`conversation`:** the last few turns of the WhatsApp thread the owner is replying to, so "haan, bhej do" resolves to *that* order.
- **`language: ["hi","en"]`:** set per owner after the first session (more accurate than auto-detect).
- **Fallback:** Sarvam STT (already wired), then the browser's own speech recognition, then typing. Flow is for the owner's dictation. Customers' voice notes arriving on WhatsApp go through Sarvam STT on the server.

### 7.2 Personalisation from history (what to build, smallest first)

| Layer | Learns from | Example | Build for the finale? |
|---|---|---|---|
| Lexicon | Catalogue, past orders, corrections | "Taaza" means Amul Taaza 500 ml, not "fresh" | **Yes**: feed it into `dictionary_context` |
| Reference resolution | The open thread, recent orders | "wahi", "same as last time", "usko bhi" | **Yes**: rules over the last order per customer |
| Owner's approval style | Past approvals and edits | Always cuts emojis, prefers "aap" | Yes, simple: store edits as preferences in the existing voice memory |
| Customer rhythm | Order timestamps | Kamla ji orders about every 30 days; it has been 33 → "remind?" | Demo with seeded data; real model (BG/NBD, below) after the finale |
| Voice output | Owner's choice | A Sarvam Bulbul voice in the owner's language; **optionally** the owner's own cloned voice (IndicF5, MIT licence) with written consent and a disclosure line | **No clone in the finale** (consent and trust risk); a Sarvam voice is enough |

### 7.3 Open-source tools worth using (checked)

| Need | Tool | Why |
|---|---|---|
| Indian-language speech-to-text, offline or cheap | AI4Bharat **IndicConformer** (22 languages, MIT) ([HF](https://huggingface.co/ai4bharat/indic-conformer-600m-multilingual)) | Fallback when paid STT is down or too costly |
| Indian-language TTS and voice cloning | AI4Bharat **IndicF5** (11 languages, MIT; clones a voice from a short reference) ([HF](https://huggingface.co/ai4bharat/IndicF5)); community Hinglish patch ([GitHub](https://github.com/harrrshall/hinglish-tts)) | Self-hosted voice; owner-voice option later, with consent |
| Who is due to reorder, who is drifting away | **PyMC-Marketing** CLV: BG/NBD and Pareto/NBD "buy till you die" models ([docs](https://pymc-marketing.readthedocs.io/en/stable/notebooks/clv/bg_nbd.html)) | Turns WhatsApp order history into "12 regulars are overdue" with a probability, not a guess |
| Did the message cause orders? | A holdout: leave a random 20% of opted-in customers unmessaged and compare order rates. Later, a Bayesian A/B in PyMC | The honest answer to "did Scout make money" (§9) |
| Demand by day and festival | Seasonal baselines from the shop's own orders, plus a festival calendar | "Rakhi in 9 days: last year's top 3 items" |
| Mandi price context | Agmarknet on data.gov.in (in the 6 Dec doc) | "Tomato cheaper this week, with source and date" |

### 7.4 Voyager, used where it earns its cost
Owner footage comes first. Voyager fills gaps only:
- **Product stills** for a WhatsApp catalogue card or price card: Nano Banana 2.1 at about $0.04 per image.
- **One short clip** when the owner has no footage of an item: Seedance 2.0 at about $0.15 per second, so a 6-second clip costs about $0.90.

**A typical week for one shop:** 4 stills and one 6-second clip ≈ $1.06, about ₹100 at ₹95/$ **[inference, arithmetic on listed prices]**. Default to stills; clips only on the owner's request. PR #140 is still unverified until a key arrives.

---

## 8. The beachhead: kirana or sweet shop?

The strategy doc argues for visual, occasion-led sellers (sweets, bakery, gifting). The evidence supports **both, for different jobs [inference]:**
- **The everyday kirana's** money is in **retention and reachability** (§6 A, B and D): answered messages, reminders, price truth, credit. This is the bigger market and the stronger "count vs make money" story.
- **The sweet shop's or bakery's** money is in **occasions** (Diwali, Rakhi, weddings): reels and pre-orders. It gives the more visual demo, and quick commerce doesn't substitute fresh mithai.

**Proposal:** demo **one mixed shop**, a sweets-and-daily-needs store: milk, paneer, bread and namkeen plus fresh mithai. It's common in Tier 2 towns **[inference; verify with the demo shop]**, so the same demo shows both the 11 pm paneer order and a festival box.

**Decision needed from Charan** (direction.md §1).

---

## 9. What we will measure (and what we won't claim)

- **Per shop per week:**
  - Messages answered by Scout, and the time to answer.
  - Orders from Scout threads (owner-confirmed), and their ₹ value.
  - Reactivated regulars (no order for 21+ days, then an order within 7 days of a message).
  - Reviews posted.
  - Opt-outs, and the mute rate.
- **Holdout:** 20% of opted-in customers get no campaign messages. Uplift = order rate (messaged) − order rate (holdout).
- **Never claim** revenue impact until that chain is logged on a real shop. Demo numbers are labelled "demo".

---

## 10. New edge cases (add to the 6 Dec table)

| Situation | Risk | Rule |
|---|---|---|
| The price card claims the shop is cheaper than an app | A false comparison or a stale app price | Compare only against a price the owner checked that day, with date and source; otherwise show the shop's price alone |
| A customer asks for credit on WhatsApp | Scout agrees on the owner's behalf | Scout never agrees to credit; it says "Bhaiya se poochh ke batate hain" and puts it on the owner's **On you** list |
| The owner says "wahi bhej do" with two customers in context | Wrong customer gets the order | Ask back once: "Kamla ji ya Sharma ji?" Never guess on money |
| A cloned owner voice | Customers feel deceived | Not in the finale; later only with written consent and a disclosure line |
| UPI link fails at night | The order is lost and the shop looks unreliable | Offer cash on delivery or pay later as the owner set; never leave a customer waiting |
| Festival rush | Scout promises stock the shop can't deliver | Read stock from the owner's last voice update; "aaj ke liye khatam" (sold out for today) beats a missed promise |
| A message seems rude or pushy in a regional language | Repeats the very "attitude" problem customers cite | A fixed polite register per language; every first message to a customer is reviewed by the owner |

---

## 11. Sources (this pass)

All are linked inline. Main ones:
- **Reports:**
  - Flourish/60 Decibels India Spotlight PDF
  - McKinsey grocery 2022
  - India SME Forum survey
  - Primus Partners/BIF
  - Zoho Indian Retailer Survey
  - WEF/IndiaAI/BCG X AI Playbook PDF
  - Bain *How India Shops Online 2026*
  - Kearney (via summary)
- **2026 economics:**
  - NielsenIQ Apr–Jun 2026 (via Outlook Business)
  - Jefferies (via Trak.in)
  - Startupfeed (quick-commerce margins)
  - Business Today Diwali 2026
  - UBS (via Open)
- **Marketing science:** Ehrenberg-Bass and LinkedIn B2B Institute papers; Square Local Economy Report 2026
- **Videos:** TV9 Bharatvarsh, Money9, Ravi Kirana Business, India Today Hindi (in the 6 Dec doc)
- **X posts:** @umedpratapsingh, @Chulbulpanda420, @HeyItsMegha, @cuteshivi77, @law_ninja, @kmr_dilip, @tankots, @ycombinator
- **Tools:** Wispr Flow API docs; AI4Bharat IndicConformer and IndicF5; PyMC-Marketing
