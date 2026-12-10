# X, YC and competitor research, 2026-12-10

Status legend: **read** = the primary page was read; **snippet** = seen in search or X results only, not opened; **not reached** = the tool path was blocked.

## What was checked

| Source | Status | Result |
| --- | --- | --- |
| YC Requests for Startups, Winter 2027 (ycombinator.com/rfs) | read | 11 requests; none is about marketing, ads, small business, or consumer creative apps |
| X search: AI video ads, small business, India | read (browser) | Competitor and warning signals below |
| X search: video generation papers | read (browser), thin | One recent paper post, not enough for a list |
| arXiv AdProducer (2611.31466) | snippet | Agentic advertising video generation; abstract not opened (WebFetch quota used up until 15:40 IST) |
| arXiv 2612.13428 (hybrid attention, autoregressive video) | snippet | Efficient long video generation; not relevant to a 30-second reel pipeline |
| Reddit | **not reached** | The browser pane refuses reddit.com; search returned vendor blogs, not threads |
| ChatGPT "Engineering Quality System" | not used this turn | Pending |

## YC Winter 2027: fit for Scout

YC's page opens with "AI's biggest bottlenecks are moving beyond the models." None of the 11 requests names marketing or small business. Two are adjacent:

- **LLMs That Write Well** (Jared Friedman): YC wants a model people enjoy talking to, with voice and style ahead of coding benchmarks. This matches Scout's core bet: the conversation has to feel good, in Hindi and Hinglish.
- **Own Your Intelligence** (Jon Xu): turn workflows into evals and training data, and carry the gains across new base models. This matches Scout's traces and eval plan, which should be told as a technical story, not as a YC pitch.

Conclusion: do not frame Scout as a YC RFS answer. Use the two adjacent asks as product pressure.

## X signals

- **Emergent (@mukundjha, Dec 8):** "#EmergentVideoAgent" claims that unlike other AI video generators, it "understands your business" and goes from research and scripting to the final edit from one prompt. This is the closest pitch to Scout's "research the shop, then make the reel." Our difference has to be proof: real shop data, cited, and a clear "we don't know" when we don't.
- **Andon Labs (via @SeeRightHere, Dec 9):** three AI models ran 15 real businesses with $15,000, real bank accounts, real ad budgets, and 77 hours. All 15 lost money, and the top performer made zero sales. Lesson for the marketing insight: a plausible plan is not an outcome. Every insight needs a measurable sales link, or it is not worth showing a shop owner.
- **Higgsfield breakdown (@PreIPOMedia, Nov 30):** a leading AI video company; useful as a benchmark for video quality, not a shop-level tool.
- **Meta scam-ad enforcement (EU DSA findings, @vsachar, Dec 3):** ad trust is tightening. Any "ad" output for a shop needs owner review before it goes out.

## Competitors and market (vendor-sourced, treat as claims)

- **Amazon Ads India with Opinium study:** 55% of Indian SMBs say AI ad tools help them compete with bigger brands. Only 2% use fully automated ad decisions, and 40% say the owner decides. Amazon is a vendor with a stake, so treat the numbers as a direction, not a fact. The "owner decides" finding supports Scout's review-before-publish step.
- **Koro (getkoro.app):** pay-per-video, INR pricing, aimed at Indian D2C brands. Its "Reddit-vetted" claim comes from its own blog, so it is not evidence.
- **c3ads.in:** a solo-founder AI video ads service for small businesses. Small, no evidence of scale.
- **Google and Zepto:** Zepto built a video generation solution on Veo. Shows large Indian retailers are building this in-house, so small shops are the gap.
- **Voice agents for Indian SMBs:** Bolna, Ringg, MyOperator, CallMissed, Gnani, Haptik, Ozonetel, Nurix. All list Hindi and Hinglish support. These are outbound or inbound call bots for call centres, not an owner's voice-first research tool. None found yet in the owner-speaks-to-the-agent space.

## Papers: what is confirmed

Only two were seen, and neither has been read. The "30 papers" list from ChatGPT (docs/research/2026-12-10-chatgpt-brainstorm.md) is unverified and must be checked against arXiv before anyone relies on it.

## Open items

1. Reddit: needs a route that is allowed. Options: ask the owner to paste threads, or use the Reddit JSON pages through a permitted fetch.
2. Read AdProducer and two or three paper abstracts once the WebFetch quota resets.
3. Run the same five queries on X for the next two days and log what changes.
4. Test Koro and Emergent with the same shop brief, and record what each gets wrong. This is the quickest competitor check.
