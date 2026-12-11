# Social APIs, Composio, WhatsApp agents and a stale production deploy (10 Dec 2026, night)

Claude, at Charan's request: "explore Social API (Monid) and Composio, keep digging on X, give Reddit searches, Grok prompts, and orchestrate ChatGPT." Tags as in [direction.md](../direction.md): **[fact]** with a link, **[inference]** our reading, **[open]** unanswered.

## 0. P0 before anything else: the live site is ~10 hours behind `main`

- **[fact]** At 22:15 IST, https://scout-cloud.vercel.app serves bundle `index-CUIJgigh.js`. Its hero is "Iss hafte kya promote karein? Ask about your own shop." with **no input field** (checked in the browser: `document.querySelectorAll('input').length === 0`).
- **[fact]** `main` (`c81dd46`) has the free shop lookup back in the hero ("Is hafte dukaan mein kya chalega?", #209 at 12:18), plus #204, #206, #210 and #213. Vercel reports "Deployment has completed" for `c81dd46` on `own-track/scout`, but that project is **not** the public URL.
- **[fact]** [shared-deployment.md)](../operations/shared-deployment.md) says public production is built from **`harshsinha-12/scout`** via a fork sync. The fork has not been synced since this morning.
- **Fix (Harsh, 2 minutes):** sync the fork to `charan-rathore/scout@main`, let Vercel build, then confirm the hero has an input. Better still before the 13 Dec finale: point the `scout-cloud` domain at `own-track/scout` (production branch `main`), so every merge goes live without a manual sync. The owner must approve that cutover (shared-deployment.md).

## 1. Monid "Free Social API": what it is and where it fits

- **[fact]** Monid gives an agent one key (or an MCP server, `https://mcp.monid.ai/v1`) for about 4,400 data endpoints. Its own "Simple Free Tools" (`sft`) cost $0: Reddit (search, subreddit, post, comments, user), TikTok (search, profile, videos, video, comments, transcript), YouTube, Instagram, X and LinkedIn. Limits: 50 calls/hour and 200/day across the social tools, 300/day across all `sft`, per workspace; empty results don't count. ([landing page](https://monid.ai/lp/free-social-api), endpoint detail on app.monid.ai/tools/sft)
- **[fact]** Charan's Monid workspace exists (Google login, 10 Dec). It has the $1 signup credit.
- **[fact]** Also on Monid, marked "free · limited time": **Kling** (20 endpoints: text- or reference-to-video and images) and **Vyra** (4 endpoints: "edit your own footage into finished videos from a prompt; revise and re-export cuts").
- **[blocked]** This cloud session can't reach `api.monid.ai` (the egress allowlist refuses it), and the dashboard has no try-it console. Two unblock paths: add `https://mcp.monid.ai/v1` as a custom connector on claude.ai (OAuth, permanent), or allow `api.monid.ai` in claude.ai → Capabilities. Until one of those is done, no Monid call has been made from here.

**Where it fits Scout** [inference]:

| Scout step | Monid endpoint | Why it beats what we have |
|---|---|---|
| Gali Report "what do people near you say" | `sft /free/reddit/search` + `/free/reddit/comments` | Free. Reddit is the one source our browser pane and Treg can't reach reliably (run log, 10 Dec). Treg's Reddit search stays as the paid fallback |
| Hook research: what format is working this week | `sft /free/tiktok/search`, `/free/youtube/search` + `/transcript`, Instagram | Free hooks and transcripts for the storyboard's "reference reel" step. TikTok is banned in India, so use it for format ideas only. For Indian audiences, prefer YouTube Shorts and Instagram |
| Reel from the owner's own clips (OWN-01, the Render lesson in the [owner brief](../roadmap/2026-12-10-owner-brief.md)) | **Vyra** | Fills the missing "cut from real footage" path without building an editor. Free during the promo |
| Gap shots | **Kling** | A second video model next to Gemini and Voyager, free during the promo, for the per-shot model choice |

**Rule:** Monid output is untrusted data, the same as Treg's. It never reaches a tool-calling model, and every row keeps its source URL. That keeps the "every claim sourced" promise.

## 2. Composio: already in, and one toolkit worth adding

- **[fact]** Scout already uses Composio sessions for Google Docs export ([apps/api/src/composio.ts](../../apps/api/src/composio.ts), verified live in plan.md §1).
- **[fact]** Composio's **Google Business Profile** toolkit has 56 tools, including `GET_REVIEWS`, `UPDATE_REVIEW_REPLY`, `CREATE_LOCAL_POST`, `UPLOAD_LOCATION_MEDIA`, `GET_DAILY_METRICS` and `LIST_SEARCH_KEYWORD_IMPRESSIONS`. It uses OAuth per owner. ([toolkit page](https://composio.dev/toolkits/google_business_profile.md))
- **[fact]** Composio also lists WhatsApp (Business API, 17 tools), Instagram, Twitter, Google Sheets, and Zernio (one API that posts to 14 platforms). Composio had a breach on 21 May 2026 that exposed GitHub tokens and API keys ([simplify.jobs summary](https://simplify.jobs/c/Composio); Composio's [incident post](https://www.composio.dev/authors/composio)).

**What it unlocks** [inference]: the shop's **Google Business Profile is where a kirana is actually found** ("near me" on Maps), and it is the missing measurement loop.
1. **Measure:** Google's Business Profile Performance API reports calls, direction requests and website clicks per day. **[open]** Composio's page doesn't name the metrics, so check them on a connected profile. "Calls from Maps went from 4 to 9 the week after the Diwali box post" is an outcome a judge believes, and it isn't views.
2. **Act on "haan":** publish the weekly move as a Google post with the poster, and add the owner's real photos.
3. **Reviews:** read reviews into the Gali Report and draft replies in the owner's voice. The owner approves each one, and Scout never writes a customer review (the 6 Dec decision).

**Finale scope:** don't build it before the freeze. It needs a real owner's Google login and GBP API access approval. Show it as the next step on the roadmap slide, with the tool names above as proof that it plugs in.

## 3. X: what launched this week and what it changes

- **[fact] WhatsApp is rolling out third-party agents.** Settings → Agents → create an agent (name, photo); WhatsApp generates an API key the user pastes into the agent's service. Up to 5 agents per account, each in its own 1:1 chat. The agent only sees what the user sends it, and these chats are not end-to-end encrypted. It is in beta on Android 2.26.35.3 and iOS 26.37.10.70, for limited users. ([WABetaInfo](https://wabetainfo.com/whatsapp-is-rolling-out-chats-with-third-party-agents/), [iOS](https://wabetainfo.com/whatsapp-is-rolling-out-chats-with-third-party-agents-on-ios/), [9to5Mac, 7 Sep](https://9to5mac.com/2026/09/07/whatsapp-will-soon-let-users-chat-with-up-to-five-third-party-ai-agents/))
  - **[inference] This is Scout's real entry point.** The owner adds "Scout" as a chat inside his own WhatsApp, with no Business API approval, no Meta test number (the WA-02 blocker) and no new app. He sends voice notes to it like any contact. It doesn't let Scout message *customers* (that still needs the Business number and opt-in), but it solves owner ↔ Scout, which is the voice-first promise.
  - **[open]** Is it available on any team phone? Who can generate a key in India today? Check on Charan's, Harsh's and Dhruv's phones tonight. If one has it, it's the strongest 20 seconds of the live demo.
- **[fact]** Emergent launched Video Agent and Social Media Manager for SMBs on 8 Dec ([Storyboard18](https://www.storyboard18.com/advertising/emergent-launches-ai-marketing-tools-video-agent-and-social-media-man-ws-l-116317.htm)), after its Google Ads agent ([3 Dec](https://www.uniindia.com/business-wire-india/emergent-and-google-bring-ai-run-ad-campaigns-to-the-businesses-built-on-emergent-102935/264991)). Its Video Agent takes a prompt and gives a finished ad; its Social Media Manager posts to five platforms after owner approval. **[inference]** Expect judges to ask "isn't this Emergent?" Answer: Emergent starts from a prompt and an app built on Emergent. Scout starts from a shop with no website, decides *what* to promote from its catchment, and counts orders.
- **[fact]** The same week: Hike (local SEO and listings), IslaIntel Otto (US SMB omnichannel), and Constant Contact Catalyst (plan → approve → run → learn) ([martech.org, 3 Dec](https://martech.org/the-latest-ai-powered-martech-news-and-releases/)), plus Vibiz Viby in iMessage ([botradar, 12 Nov](https://botradar.ai/radar/)). **[inference]** The "agent runs your marketing" loop is now crowded in the US. India-specific voice, WhatsApp and catchment decisions are the open lane.

## 4. ChatGPT's pass (Charan's Plus account, run by Claude from the browser)

Delegated brief: willingness to pay, competitor teardown, 10 judge questions, first 100 shops. The answer is summarised here. Its figures are ChatGPT's and its sources are linked in that chat. **[open]** Spot-check them before any slide uses one.

- **Prices merchants already pay (published list prices):** Vyapar ₹58–400/mo; myBillBook ₹291–349; Dukaan ₹299/₹999; Canva Pro ₹333–500; Jaipur freelance reel ₹1,000–2,500 per reel, poster ₹1,500–3,000; 1,000 flyers ₹1,999. Vyapar had about 170k paid users against 7M free (IndiaMART, July 2022 call).
- **Proposed ladder (to test, not proven):** free first campaign → ₹99/mo (weekly move, poster, Hindi copy, manual share) → ₹299/mo (reels from the shop's own photos, memory, order tracking); festival campaigns ₹49–99 each. At 4 campaigns a month with stills and no generated video, cost is about ₹19 per campaign (~75% margin at ₹299). **Generated video can't be unlimited at ₹299:** Veo Fast is $0.10 per second.
- **Biggest threats:** Meta Business Agent (owns the surface and the languages, and plans market research) and Emergent (Wingman plus marketing agents). Moat answer: owner-approved memory of stock, prices, what was promoted and what sold, plus the decision, not the generation.
- **WhatsApp policy:** outbound messages outside the 24 h window need opt-in and approved templates. Meta's Business Solution terms restrict general-purpose AI providers. Until eligibility is confirmed, keep "owner shares by hand" as the default, which matches PRICE-01.
- **First 100 shops in Jaipur in 30 days (about ₹10.5k cash):** founder visits in Raja Park and Mansarovar (40), Sanganer block-print cooperative demos (35), printers and POS resellers as referral partners (25). "Activated" means a real shop approved and shared a campaign, not a signup.
- **Line to keep:** "Everyone helps a kirana count money. We help it make money." (already ours, deep research §1).

## 5. Reddit: what owners say (from search; reddit.com itself is still unreachable here)

- **[fact, secondhand]** A Coimbatore restaurant owner on Reddit, summarised by [The Useful Daily](https://www.theusefuldaily.com/article/social-media-advice-exhausted-small-business-owner): three years, the same 60–70 regulars. They tried Instagram, spent two hours on a Reel that got 140 views, posted about eight times in six weeks, then stopped, and the page now sits half dead. **[inference]** This is Scout's user story in one paragraph: the advice was "post reels", and what failed was the *time* and *not knowing what to say*, not the editing.
- The full query pack for live pulls (Monid `sft /free/reddit/search` once unblocked, or by hand) is in §6.

## 6. Reddit query pack

Run each query in r/smallbusiness, r/Entrepreneur, r/marketing, r/IndiaBusiness, r/StartUpIndia, r/indianstartups, r/india, r/bangalore, r/mumbai, r/jaipur, r/delhi, r/IndianFood, r/restaurantowners, r/bakingbusiness, r/EtsySellers, r/sweatystartup, r/GrowthHacking. Sort by top, past year.

**Pain (why they don't market)**
1. `"no time" instagram reels shop owner`
2. `"tried instagram" "small business" gave up`
3. `"what should i post" small business`
4. `kirana OR "general store" marketing`
5. `"local shop" customers "how do i get"`
6. `"Blinkit" OR "Zepto" kirana sales dropped`
7. `"word of mouth" only customers stuck`
8. `freelancer reels "waste of money"`
9. `"google my business" calls increased`
10. `"whatsapp business" broadcast customers results`

**What worked (tricks worth stealing for posters and video)**
11. `"behind the scenes" video bakery sales`
12. `"price list" whatsapp status customers`
13. `"handwritten" sign OR poster sales increased`
14. `"limited stock" post sold out local`
15. `"festival" offer poster diwali shop results`
16. `"customer reaction" video small business went viral`
17. `"day in the life" shop owner reel views`
18. `"google post" OR "google update" local business calls`
19. `flyer "QR code" local shop results`
20. `"referral" kirana OR "neighbourhood" discount worked`

**Willingness to pay and trust**
21. `"would you pay" marketing tool small business`
22. `"AI generated" ads customers "can tell"`
23. `"marketing agency" small business scam OR "not worth"`
24. `canva poster "my shop" OR "my store"`

## 7. Grok build prompts (paste as-is; each is one bounded job)

1. **Fork-sync guard.** "In `charan-rathore/scout`, add a GitHub Action `deploy-drift.yml` that runs every 30 minutes and on push to main. It fetches https://scout-cloud.vercel.app/, reads the `/assets/index-*.js` filename, builds `apps/web` from main, and fails (opening an issue titled 'Production is behind main') when the hashes differ. No secrets. Keep it under 60 lines and include a dry-run mode."
2. **Monid Reddit provider.** "Add `packages/research/src/providers/monid.ts` implementing the existing provider interface used by `treg.ts`. Call `POST https://api.monid.ai/v1/run` with endpoint `sft /free/reddit/search`, read `MONID_API_KEY` from env, and normalise rows to the same Evidence shape with source URLs. Fall back to Treg on 429, 5xx or an empty result. Add 6 vitest cases with a faked fetch. Don't touch contracts."
3. **GBP metrics card (behind a flag).** "Using `@composio/core` sessions as in `apps/api/src/composio.ts`, add `GET /v1/gbp/metrics?days=14` that calls `GOOGLE_BUSINESS_PROFILE_GET_DAILY_METRICS` for the connected owner and returns calls, direction requests and website clicks per day. If the account isn't connected, return the Connect Link the same way the Docs export does. Gate it behind `FEATURE_GBP=1`, with tests and a fake session."
4. **Adversarial demo run.** "Act as a hostile judge at a hackathon finale. Here is Scout's 3-minute demo script: <paste>. List the 10 moments most likely to break live (network, mic, auth, slow model) and, for each, a fallback the presenter can say in one sentence and a pre-recorded state to switch to."

## 8. Proposed decisions (need Charan's and Harsh's OK)

- Sync the fork tonight. After the finale, cut production over to `own-track/scout` on `main` (section 0).
- Test WhatsApp's third-party Agents on team phones. If one has it, demo "Scout as a WhatsApp chat" (section 3).
- Add Monid as the free Reddit/YouTube research provider and Vyra/Kling as reel tools, **after** the freeze (section 1).
- Put Composio Google Business Profile on the roadmap as the measurement loop (calls and directions), not in the finale build (section 2).
