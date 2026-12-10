# Voice AI apps, geo-targeting and WhatsApp: where Scout should head (10 Dec 2026)

Owner's ask: break down voice-first apps that make things simple, find how a single shop can use geo and IP targeting, and use WhatsApp more creatively. Tags: **[fact]** with a source, **[inference]** our reading. Sources are at the end.

## 1. Who else does voice AI for Indian small businesses, and the gap

| Product | What it does | Who it serves |
|---|---|---|
| JoyzAI | Answers and makes sales calls, qualifies leads, follows up on WhatsApp [1] | Indian SMBs that sell over the phone |
| MyOperator, CallMissed, Ringg AI | Cloud telephony plus voice agents plus WhatsApp; multilingual, high-volume calls [2][3] | Call-heavy SMBs |
| Yellow.ai, Verloop.io | Omnichannel support bots (voice, chat, WhatsApp) [4] | Enterprises, e-commerce support teams |
| SarahAI, Emergent's Wingman | Assistant that lives inside WhatsApp, understands voice notes, runs the owner's day [5][6] | Busy SME owners |
| Vyapar AI (paper) | Offline Hinglish voice commands for stock, invoices, payments [7] | Shop owners on Android |
| Meta Business AI / Business Agent | Answers customers' WhatsApp chats for free (see direction.md, 7 Dec) | Every WhatsApp Business user |

**[inference] The pattern:** almost everyone automates the *customer-facing* side (answer the phone, reply to chats, qualify leads), and Meta now gives that away. Almost nobody sits on the *owner's* side and decides what to sell this week, to whom, and in what words. That is Scout's lane, and it matches the 7 Dec decision in direction.md.

**What the simple ones get right (rules for Scout):**
1. **No new app.** The assistants that stick live in WhatsApp; voice notes work natively, with no "tap to record" screen to learn [5][8].
2. **One question, one answer, in speech.** The owner says one thing; the reply is one spoken line plus one thing to send. No dashboards.
3. **Act, don't advise.** Wingman-style agents do the task (send, schedule, remind) rather than describing it [6].
4. **Native script and code-mixing.** Hinglish and regional typing are already on the phone; Scout must hear and answer in them.

**Direction for Scout (proposal, needs owner OK):** the owner sends a voice note ("is hafte kya chalega?") → Scout replies with a voice note: one move, why, and a ready reel and message → owner says "haan" → Scout sends to opted-in regulars and counts orders. The web app becomes the owner's setup and receipts page, not the main surface.

## 2. Geo and IP targeting for one shop

**What the platforms offer:**
- Meta (Instagram and Facebook) targets by city, a radius of 1 to 80 km, or postal code clusters; localised CPM in India runs about ₹40 to ₹150 [9].
- Google's local pack and Google Business Profile drive "near me" decisions; sponsored local-pack listings went from under 3% to about 22% of tracked mobile keywords between Nov 2025 and Jan 2026 [10][11].
- **A pin code is too coarse for a shop:** one Indian pin code can hold hundreds of thousands of households, which is why GroupM moved to 1,000 m geo-cells [12].

**IP targeting [inference]:** useful for B2B (an office's IP block) and for country or city. For a neighbourhood shop it is weak: Indian mobile traffic sits behind carrier NAT, so an IP maps to a city, not a street. Scout should not sell IP targeting to a kirana. It should use the platforms' radius targeting and the shop's own customers.

**Who lives around the shop, from public data (no tracking of individuals):**

| Source | What it gives | Grain |
|---|---|---|
| Census 2011 Primary Census Abstract, via Population Finder | 85 indicators: population, households, literacy, workers by type [13] | Ward, town, village |
| Census HL-14 | Share of households owning a phone, TV, two-wheeler, car, banking access [14] | Town, ward (urban) |
| All India Pincode Directory API (data.gov.in) | Post offices, district and state for each pin [15] | Pin code |
| Local Government Directory (LGD) | Ward and local-body codes to join the tables [16] | Ward |
| OpenStreetMap (Overpass) and Google Places | Schools, offices, hospitals, temples, rival shops near the pin | Points |

**The proposed "catchment card" (1 km around the shop):** households (Census ward), purchasing-power hints (HL-14 assets), the day's anchors (schools at 8 am and 2 pm, offices at 6 pm, temple days), rival density (Places), and occasions (festival calendar). Scout turns it into one spoken line: "Aapke 1 km mein 3 school hain; 2 baje chhutti ke waqt samose aur cold drink ka combo chalega." Census 2011 is old [inference]: label it with its year and weight the live signals (reviews, Places, orders) higher.

## 3. WhatsApp, more creatively

Baseline facts: over 73% of Indian businesses use WhatsApp with customers [17]. The free Business App lets a broadcast reach only contacts who saved the number, at most 256 per list [18]. The API adds templates, automation, catalogs with payments in India, and click-to-WhatsApp ads [17][19]. The Business Calling API (July 2025) adds voice calls inside WhatsApp [6].

Ideas ranked by how well they fit one shop (all opt-in, owner says "haan" first):
1. **Status as the shop's daily TV:** one 15-second reel a day on WhatsApp Status, made by Scout from the shop's own clips (the new cleaner). Every customer who saved the number sees it, and it costs nothing.
2. **QR at the counter → opt-in → "regulars" list:** turns the 256-contact cap into named groups (morning milk buyers, festival-box buyers).
3. **Price card:** the three staples where the owner beats the app price today, sent at 7 am to regulars (already in direction.md).
4. **Pre-order flows for festivals:** a WhatsApp Flow form ("kitne dibbe, kab chahiye") a week before Diwali; the owner gets a voice-note summary of orders.
5. **Click-to-WhatsApp ads on a 1 to 2 km radius** with the best reel; the reply lands in the owner's chat, not a website.
6. **Voice-note replies in the owner's language** for the owner's own messages (Sarvam), never pretending to be the owner.
7. **"Wapas aaiye" nudges:** regulars not seen for 3 weeks get one friendly line and the week's move. Measure orders against a 20% holdout.

## Sources

1. JoyzAI, best AI voice agent platforms 2026: https://joyz.ai/blog/best-ai-voice-agent-platform/
2. JoyzAI, best AI voice agent for small business: https://joyz.ai/blog/best-ai-voice-agent-for-small-business/
3. CallMissed comparison 2026: https://www.callmissed.com/blog/best-ai-voice-agent-small-businesses-2026-5
4. GoodBox, best AI voice agents in India: https://www.goodbox.ai/resources/best-ai-voice-agents-in-india
5. SarahAI, what Indian SMEs need: https://thesarahai.com/blog/what-busy-smes-in-india-need-from-ai-assistant
6. Jigsawkraft, AI tools for small business India 2026: https://www.jigsawkraft.com/post/best-ai-tools-for-small-business-india-2026
7. Vyapar AI, IJERT 2026: https://www.ijert.org/vyapar-ai-voice-first-business-assistant-for-small-enterprises-ijertv15is061078
8. ind.ai, WhatsApp AI assistant for India: https://ind.ai/learn/whatsapp-ai-assistant-india
9. AdSpyder, localised Instagram ads: https://adspyder.io/blog/localised-ads-on-instagram/
10. PPC Land, hyperlocal advertising: https://ppc.land/hyperlocal-advertising/
11. CleverTap, hyper-local geo-targeting: https://clevertap.com/blog/hyper-local-geo-targeting/
12. Social Samosa, GroupM Geo Granularity: https://www.socialsamosa.com/2023/06/groupm-new-hyperlocal-audience-targeting-solution/
13. Census of India, Population Finder 2011: https://censusindia.gov.in/census.website/data/population-finder
14. Census tables (HL-14) as used in a village model: https://censusindia.gov.in/census.website/data/census-tables
15. All India Pincode Directory web service: https://ap.data.gov.in/catalog/all-india-pincode-directory-through-webservice
16. Esri India boundary sources (LGD, Census, ECI): https://www.esri.in/content/dam/distributor-share/esri-in/pdf/products/about-arcgis/arcgis-buisness-analyst/india-admin-boundary-demographics-2025.pdf
17. Ozonetel, WhatsApp for marketing: https://ozonetel.com/whatsapp-for-marketing/
18. Spur, WhatsApp marketing India: https://www.spurnow.com/es/blogs/whatsapp-marketing-india
19. MSG91, WhatsApp Business API solutions 2026: https://msg91.com/guide/en/msg91-whatsapp-business-api-real-life-solutions-in-2026-
