# Kirana owners, WhatsApp and voice: evidence, rules and edge cases (6 Dec 2026)

Supports [docs/direction.md](../direction.md). Tags: **[fact]** with a source, **[inference]** our reading, **[open]** unanswered. Anecdotal sources are marked.

---

## 1. What the hackathon itself asks for

- **[fact]** The small-business track's own example is *voice bookkeeping for shopkeepers*, and what it says the track unlocks is *digital tools for India's kirana stores* ([hackos.scaler.com/wispr](https://hackos.scaler.com/wispr/)).
- **[fact]** At the finale, shortlisted teams **build and demo in person** in front of Wispr leadership, AI founders and investors. Per-round judging criteria live on the logged-in dashboard. **[open]** We have not read the Round 2 problem statement or the finale criteria; someone must copy them in from the dashboard.
- **[fact]** The launch press said the Round 2 master class covered idea identification, then a one-hour hands-on session taking an idea to a proof of concept, plus guidance on evaluating prototypes ([The Wire/PTI](https://m.thewire.in/article/ptiprnews/scaler-and-wispr-flow-launch-india-runs-on-voice-a-nationwide-hackathon-to-build-voice-first-solutions-for-bharat)). **[open]** We found no public recording on Scaler's YouTube.
- **[fact]** Nexus Venture Partners is named as an investor at the finale ([Business Standard/ANI](https://www.business-standard.com/content/press-releases-ani/scaler-and-wispr-flow-launch-india-runs-on-voice-a-nationwide-hackathon-to-build-voice-first-solutions-for-bharat-126111800911_1.html)), and Nexus also backed HelloSol (§5).
- **[fact] Other teams in our theme** ("Livelihoods and small business") built, among others: voice udhaar ledgers for kiranas ([Khata Dost](https://github.com/Blop77/khata-dost-voice), [Voice Khata](https://github.com/Atishyy27/voice-khata), [KarnaSakshi](https://github.com/jagadiswarambati/KarnaSakshi)), shop-profile assistants ([Showcaseme](https://github.com/aravind-showcasemetech/showcaseme-for-business)), job-guarantee receipts and loan-understanding agents. **[inference]** Bookkeeping is the crowded lane; we found no other growth/marketing entry. Say so in the pitch: *"Everyone helps the kirana count money. We help it make money."*

## 2. How kirana owners adopt technology

- **[fact]** Willingness is high: Redseer found 70% of kiranas in major cities willing to adopt technology to run the business, against about 3% tech-enabled in 2018 (cited by [Cornell](https://business.cornell.edu/centers/2026/05/13/indias-digital-pull-revolution/)).
- **[fact]** In a survey of 1,003 Jaipur shops, infrastructure and cost were **not** the barrier: almost all could meet the prerequisites, yet about 42% used digital payments. The top reason given was *lack of customer demand* (54% of non-users), then lack of awareness and fear of being cheated (about 42% each). The authors conclude that low perceived benefit, not cost, holds adoption back (Ligon et al., [PLoS ONE 2019](https://pmc.ncbi.nlm.nih.gov/articles/PMC6668901/)).
- **[fact]** In a field experiment, free management consulting raised productivity at Indian textile firms, and the authors attribute the earlier non-adoption mainly to **informational barriers**: firms did not know the practices existed or what they did (Bloom et al., [QJE 2013](https://are.berkeley.edu/~aprajit/DMM.pdf)).
- **[fact]** In an RCT with 852 small firms, **marketing** training raised profits through a growth path (more sales, more stock, more hiring), while finance training worked through efficiency (Anderson, Chandy & Zia, [Management Science 2018](https://lbsresearch.london.edu/id/eprint/853)).
- **[fact]** UPI's spread increased formal credit access, including for new borrowers, without a rise in defaults ([NBER w33259](https://www.nber.org/papers/w33259)). **[inference]** A digital trail is worth something to the shop beyond marketing.
- **[fact]** Brands already market *through* kiranas' WhatsApp: a confectionery brand gave retailers ready-made WhatsApp Status designs for a Rakhi campaign ([Kirana Club case](https://insider.kirana.club/p/how-did-this-fmcg-brand-leverage-whatsapp-to-reach-70l-customers)). **[inference]** That is a business model: an FMCG brand funds Scout's Status content for its retailers.
- **[fact, anecdotal]** On X, a founder building for Bharat users reported that many send voice notes asking to be answered by voice note because they cannot read ([@rohan_sinha_](https://x.com/rohan_sinha_/status/1430816321906692098)).

**What this means for Scout [inference]:**
1. Show value on the first use, on the owner's own shop (the Gali Report on their Maps listing), not a tutorial. Adoption follows perceived benefit (Jaipur study) and information (Bloom).
2. Lead with marketing that grows sales (Anderson et al.), and leave bookkeeping to the many teams already doing it.
3. Reply in **voice notes** in the owner's language, with text as a second channel.
4. Make one tap or one "haan" the only approval step.

## 3. What owners are going through (news, last year)

- **[fact]** A 54-year-old store owner of 25 years said business is down 30%; the students and working people who used to buy from her stopped coming ([Indian Chronicle via Magzter](https://www.magzter.com/hi/stories/newspaper/Indian-Chronicle/DISCOUNTED-TO-DEATH-THE-SILENT-SLIDE-OF-INDIAS-KIRANA-SHOPS)).
- **[fact]** A Ghaziabad shopkeeper of 10+ years planned to close because regular customers stopped coming; Elara Capital estimated quick commerce could wipe out 25–30% of kiranas ([Deccan Herald](https://www.deccanherald.com/business/is-this-the-end-kiranas-struggle-to-keep-up-with-quick-commerce-3250584)).
- **[fact]** FRAI cited a JP Morgan study in which 60% of offline grocery stores in Mumbai reported lower volumes as dark stores spread ([Lokmat/IANS](https://www.lokmattimes.com/business/rapid-rise-of-quick-commerce-hampering-kirana-shops-income-industry-body/amp)).
- **[fact]** Shopkeepers say they are adapting by taking orders on WhatsApp and over the phone ([Outlook Business](https://www.outlookbusiness.com/start-up/news/nearly-2-lakh-kirana-stores-close-as-battle-for-survival-against-quick-commerce-players-intensifies)); some ask that quick commerce partner with shops instead of building dark stores ([Free Press Journal](https://www.freepressjournal.in/pune/app-ed-out-how-quick-commerce-is-pushing-punes-kirana-stores-to-the-brink)).
- **[fact, anecdotal]** A Hindi news video summary notes that credit (udhaar) leaves shops short of cash to restock ([summary](https://recapio.com/digest/kirana-store-pr-aaii-bddii-aapht-12-laakh-dukaanen-huiin-bnd-grocery-shops-by-shalabh-dikshit-offici)).
- **[open]** We have not watched full YouTube ground reports; these are print and summaries.

## 4. WhatsApp: sending on the owner's behalf (it is possible, with rules)

- **[fact] Coexistence:** one WhatsApp Business **app** number can also run on the Cloud API, so the owner keeps the phone app and an approved partner's software can send and receive on the same number. Up to six months of 1:1 chats can sync, and India numbers are supported. The app must be version 2.24.17+, onboarding goes through a Solution Partner or Tech Provider (Embedded Signup), a Meta Business Portfolio is needed, the history sync must be requested within 24 hours, and group chats do not sync ([DEV/wabbin](https://dev.to/wabbin/whatsapp-coexistence-use-the-business-app-and-api-on-one-number-51a0), [marvinbox](https://www.marvinbox.com/en/whatsapp-coexistence-mode), [Samcom](https://www.samcomtechnologies.com/blog/whatsapp-coexistence-use-the-business-app-and-the-cloud-api-on-the-same-number)).
- **[fact] Opt-in:** a business may message people only if they gave their number and opted in to messages from it ([WhatsApp Business Policy](https://whatsappbusiness.com/policy/hi/)). Opt-in can be collected in person, on paper, by SMS, IVR or in a WhatsApp thread, must name the business, and should be per message category with a clear way out ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in)).
- **[fact] Templates and the 24-hour window:** free-form replies are allowed within 24 hours of the customer's last message; outside it, only approved templates ([policy](https://whatsappbusiness.com/policy/?id=0)).
- **[fact] Per-user marketing limits:** WhatsApp may cap how many marketing templates a person gets from all businesses, adapting to their engagement ([Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits/)); blocked sends return error 131026 ([CleverTap](https://clevertap.com/blog/navigating-whatsapps-new-marketing-message-limits-a-comprehensive-guide/)).
- **[fact] Prices (India, from 1 Oct 2026):** marketing ₹0.8631 per delivered message; service ₹0.115 after the first 1,000 free per number per month (see direction §4).
- **[fact] For the demo:** the Cloud API's test number sends free messages to up to five allow-listed phones, with no business verification ([Meta, Get Started](https://developers.facebook.com/docs/whatsapp/cloud-api/get-started/)).

**Design [inference]:**
- The owner says *"sabko bata do, naya stock aaya"* → Scout prepares the message and a list of **opted-in** customers → plays it back as a voice note → the owner says **"haan, bhejo"** → Scout sends.
- Customers who wrote in the last 24 hours get a free-form (service) reply; others get an approved marketing template.
- Scout keeps an opt-in record per customer (when, how, which categories) and honours "stop" at once.
- A 10-minute undo window before sending, and Rewind keeps every version of the message.

## 5. HelloSol, and what it suggests for a shop's WhatsApp

- **[fact]** Sol reads Gmail for commitments ("I'll send…", "I'll set up a meeting"), gathers the context, does the work and waits for approval before anything is sent; it shows open loops per person. It raised $4M from General Catalyst and Nexus Venture Partners, among others ([hellosol.app](https://hellosol.app/), [CXOToday](https://cxotoday.com/media-coverage/sol-emerges-from-stealth-with-4m-for-ai-that-finds-and-does-the-work-you-promised-in-email/)). The "On you / On others" tabs and "Ask Sol" are from the owner's screenshots of the product.
- **[inference] The same idea on a shop's WhatsApp** (once coexistence gives Scout the chats):

| Tab | What lands there | What Scout prepares |
|---|---|---|
| **On you** (owner must act) | "Bhaiya 2 kg atta bhej do"; "Saturday ka cake ready hai?"; a price question; a complaint | the reply as a voice note, the order note, a polite "kal tak" |
| **On customers** (someone owes the shop) | promised to pay udhaar on Friday; said "kal aaunga"; asked to hold an item | a gentle reminder on the day, only if the owner approves |
| **Loops by topic** | Diwali hampers (12 asked, 7 confirmed); "paneer kab aayega" (5 people) | one broadcast to exactly those 5 when stock arrives |

- **[inference] Why this is marketing, not just an inbox:** "5 people asked for X" is demand nobody else sees; "who hasn't ordered in 3 weeks" is a retention list; a delivered order is the moment to ask for a review (§6). It turns WhatsApp traffic into the weekly move.
- **[inference] Learned memory:** each confirmed fact ("Sharma ji takes Amul Gold", "closed Tuesdays") becomes a Rewind revision the owner can hear back and undo ("woh galat hai, Tuesday nahi Monday").
- **[inference] Scope for the finale:** only the **On you** list with three kinds (order, question, complaint) on the test number, plus "5 people asked for X → tell them". Everything else waits.

## 6. Reviews: what Scout may and may not do

- **[fact] Google:** reviews must reflect a genuine experience; offering anything in exchange for posting, changing or removing a review is fake engagement and prohibited; businesses may ask customers to review through a link or QR code ([Google](https://support.google.com/business/answer/3474122?hl=en-IN)). Selectively asking only happy customers (review gating) is also prohibited ([Google Maps report form](https://support.google.com/maps/contact/14718793?hl=en)). Violations can unpublish a profile's reviews, block new ones for a period and show a warning ([Google](https://support.google.com/business/answer/14114287?hl=en-GB)).
- **[fact] India:** IS 19000:2022 on online consumer reviews applies to any organisation publishing reviews, including sellers collecting from their own customers ([MediaNama](https://www.medianama.com/2022/12/223-summary-bis-standard-online-reviews-e-commerce/)); violations may be treated as unfair trade practice ([Zee Business](https://zeebiz.com/india/news-government-launches-framework-against-fake-reviews-on-e-commerce-sites-to-safeguard-protect-consumer-interest-208867)).

**So, the review loop we can build safely [inference]:**
1. After an order is delivered, Scout asks **every** customer (no filtering), in their language, as a voice note: *"Kaisa laga? Ek line bol dijiye."*
2. The customer answers by voice. Scout transcribes **their own words** (no rewriting beyond fixing obvious speech-to-text errors, shown to them) and sends back the Google review link with their words ready to paste.
3. The customer posts it themselves. No discount, no reward, no "only 5 stars".
4. A complaint also goes to the owner as an **On you** item, but the customer still gets the link.
5. Their exact words feed the weekly move and the reel hook (Scout already takes hooks from real reviews).

**Never:** Scout writing a review the customer didn't say; asking only happy customers; any incentive; posting on a customer's behalf.

## 7. Market, policy and trend updates (what's real)

| Signal | Source | Status |
|---|---|---|
| Daily wholesale prices for 300+ commodities by mandi | Agmarknet via [data.gov.in](https://data.gov.in/resource/current-daily-price-various-commodities-various-markets-mandi) | Public, free key |
| Search interest by region | [Google Trends API](https://developers.google.com/search/apis/trends) | **Alpha, apply first** |
| Government schemes and rule changes | PIB press releases, ministry sites | Public; link the official page, never paraphrase eligibility |
| Festivals and local events | a hand-kept calendar per state | Ours to maintain |
| Rivals and reviews on the street | Treg (already in Scout) | Live-verified for other endpoints |

**[inference] Scope:** no news feed. The weekly move may cite **one** outside signal ("tomato prices down 20% this week at your mandi") with its source and date. Scheme alerts only link the official page and say "check eligibility there".

## 8. Edge cases we must handle

| Situation | What Scout does |
|---|---|
| Customer never opted in | Not on the send list; Scout says how many were left out and why |
| Owner says "haan" to the wrong message | 10-minute undo before sending; Rewind restores the previous version |
| Marketing limit hit (error 131026) | Mark "not delivered, WhatsApp limit"; never retry in a loop |
| Template rejected by Meta | Fall back to a utility template if honestly utility, else tell the owner |
| Outside the 24-hour window, no template | Don't send; offer a template or a call |
| Noisy shop audio, code-mixed speech | Read the key facts back ("2 kg atta, Sharma ji?") before acting; ask once, then fall back to buttons |
| Wrong language detected | Reply in the language of the last message; owner can say "Hindi mein bolo" |
| A negative review or complaint | On-you item for the owner; never hidden from the review link |
| Udhaar or payment talk | Never posted anywhere; reminders only with the owner's yes; no amounts in broadcasts |
| Customer data (numbers, chats) | Stored per shop, with the purpose noted, deletable on request; nothing used across shops |
| A minor or a passer-by in an owner's clip | Warn before using; don't use faces without consent |
| Music in an owner's clip | Strip or replace with licensed music; no copyrighted tracks |
| A scheme or price claim | Always with source and date; never advise on tax or eligibility |
| Coexistence sync window missed | Start fresh with new chats only; say so |
| Owner's phone offline | Queue until it reconnects; nothing sent without the owner's yes |
