# Render, video papers, geo data and decks, 2026-12-10

Status: **read** = the primary page or PDF was read (abstract or summary tool); **snippet** = search result text only; **not done** = not yet attempted.

## 1. How Render works (read: tryrender.ai)

Render describes itself as an AI marketing agent for small businesses with three parts: making ads, running them (Autopilot), and posting to social accounts. The page's flow:

1. **Input.** A plain-language description of the business, optional Brand Kit (logo, colours, products, voice), optional footage. Render asks questions only when it needs a decision.
2. **Making.** Script and shots, AI video (including AI actors), voiceover in 32 languages or the owner's voice, music per ad, captions, and a timeline editor. Footage ads: Render watches each clip, picks the best moments, and cuts them into an ad with the offer at the end.
3. **Model choice.** An AI Playground lets the owner pick from 27 video and image models.
4. **Launch.** The owner sets a monthly budget and channels (Meta, Google Search, YouTube, TikTok, streaming TV, email, direct mail). Render makes and launches the ads.
5. **Autopilot.** Checks every result each day, pauses ads that aren't working, cuts wasteful search terms and tunes bids, makes new versions of what works, and reports back. The page does not state its thresholds.
6. **Owner controls.** Budget never changes without approval. Owners can require approval before new ads go live, approve each mailing, and set each social platform to "Just post", "Ask me", or "Ideas only".

Points I could not verify: the traction figures (a third-party profile claims $1.7M ARR and 1,000+ paying businesses; treat as unconfirmed) and the pricing (the page shows two conflicting price sets).

**What we take and what we change**

- Take: the one-page flow (describe, approve, launch), per-platform approval modes, and the daily report.
- Change: Render's research step is not described. Scout's edge is the shop's own catchment, its real reviews and prices, and Hindi/Hinglish voice. Render's Autopilot changes ads by itself. Scout should show the owner each change and ask first, in a language they speak.
- Gap to test: whether an owner in a kirana shop can use Render's chat-based editing at all. Render's page assumes an English-speaking owner.

## 2. Papers

Found 22 unique in-window papers (Dec 2025 onward) by search: 7 read through a summary or abstract, 15 seen in snippets only. None read in full.

**Read (summary tool or abstract)**

| arXiv | Date | What it does | Why it matters to us |
| --- | --- | --- | --- |
| 2611.13178 Multimodal Judges Flag, Humans Decide | Nov 2026 | Automated judges flag problems in each scene; a human accepts or dismisses each flag. Product judge AUC 0.84; reviewers marked the product wrong on 60% of scenes with judges visible. | Our review step. The design is the same as Scout's "owner confirms", and it names the failure: judges over-flag, so humans must stay in the loop. |
| 2611.31466 AdProducer | Nov 2026 | A research-and-planning agent writes a storyboard from web and image search; a frozen generator follows it. Two-stage SFT then RL. PG-Score for product correctness rises from 17.3 to 51.3 on one generator. | Closest to Scout's research-to-reel design. Confirms that research before generation is the lever. |
| 2606.19103 ProductConsistency | Jun 2026 | SFT on 87k product edits, then RL on 869 product images with a cyclic caption reward. Character error rate cut 5x on Qwen-Image-Edit-2511. | Keeps the shop's product name and packaging correct on the poster. Small RL set; reward can be gamed. |
| 2601.22143 JUST-DUB-IT | Jan 2026 | Dubs a video into another language with one audio-video model and a small LoRA, trained on synthetic same-speaker clips. | Hindi/Hinglish dubbing of owner videos without a voice studio. Hardware not stated. |
| 2605.12480 OmniNFT | May 2026 | RL fine-tuning of LTX-2 for joint audio-video, with separate rewards per modality. | Sync quality. No numbers in the summary. |
| 2605.12179 SyncDPO | May 2026 | Preference learning for audio-video timing; negatives are rule-based timing distortions. | Cheap sync training data. No numbers in the summary. |
| 2602.08794 MOVA | Feb 2026 | Open audio-video model with LoRA fine-tuning support. | The one open model we could fine-tune on our own footage. |

**Found by search only (snippet; not yet read)**

- 2610.10047 AdSpark: a 300K-sample product-centric ad dataset from a major e-commerce platform, with six-dimension evaluation.
- 2611.24116 EVF-Bench: e-commerce visual effects benchmark, including text stability.
- 2602.08355 E-VAds: e-commerce short-video understanding benchmark (19,785 QA pairs).
- 2603.02137 NextAds: personalised video advertising as a generation paradigm.
- 2608.18607 VA-Judger: a reward model for joint video-audio.
- 2610.17234 IsoVRBench: video reward modelling without human feedback.
- 2512.22170 SoliReward: reward hacking and annotation noise in video reward models.
- 2610.19290 Kandinsky S2V 1.0: audio-driven avatar video, multilingual, 25 fps.
- 2604.19858 Wan-Image: image model with long text rendering and identity preservation.
- 2605.20807 Subject-driven generation with text rendering (100k text-aware pairs).
- 2602.21402 FlowFixer: detail-preserving subject-driven generation.
- 2610.25716 LEVI: identity fidelity benchmark.
- 2512.23245 ASemConsist: training-free identity-consistent generation.
- 2602.19163 JavisDiT++ (ICLR 2026): frame-level audio-video sync via temporal-aligned RoPE.
- 2602.12160 R2AV: reference-based human audio-video generation and editing.

**Count:** 22 in window. Still needed for the "30 papers" target: 8 more, and read depth on the 15 snippet-only ones.

**Not done:** reading the full PDFs. I need to read the method sections, not only abstracts, before any of these drives a design decision.

## 3. Geo data

**Pincode directory (done, real data).** I downloaded the All India Pincode Directory mirror (157,126 rows) and profiled it:

- 19,300 distinct PIN codes, 157,126 post offices, 36 states and union territories.
- 1,168 PIN codes map to more than one district. The app must show the ambiguity, not hide it.
- 3 rows have missing coordinates.

The official source is data.gov.in, which has no live API: its catalogue page says The API for this resource does not exist. So the app loads a file. I built `data/geo/pincode-index.json` (19,300 PIN codes, 1.9 MB) with `scripts/geo/build-pincode-index.py`, with tests in `scripts/geo/test_build_pincode_index.py` (5 pass).

**Google Trends (checked; limited).** Google has an API, but it is an alpha open to approved testers. It breaks data down by region and subregion breakdowns, as defined in the ISO 3166-2 standard. One academic access note says it does not guarantee DMA-, county-, ZIP-, or city-level access. So Trends can give us state and district interest, not pincode interest. Next step: apply for the alpha, and use state and district until access comes.

**Customer footprint from IP addresses (not done; and I don't recommend it).** IP addresses give a city at best. A kirana shop's real customers are within walking distance, which IP cannot resolve. A realistic route is to target by pincode or radius inside the ad platforms and to use the shop's own address for the centre. I have not verified what Meta or Google allow for India pincode targeting, so this stays an open item.

**Other public APIs (not done).** Not researched in this pass.

## 4. Decks (partly done)

Public decks that show how to present a startup well, to study for the competition:

- Superside, 34 pitch deck examples, updated June 2026, each with a standout move per deck.
- Cirrus Insight, 60+ real decks you can open, including Airbnb and Uber.
- Business Insider's set of 17 ad and marketing AI decks (via AOL), including a $25M seed led by Kleiner Perkins for MAI.
- Business Insider's Fluency deck ($40M Series A, redacted).
- YC's Sprites and Uplane profiles are marketing AI competitors, not decks; I haven't opened their decks.

Not done: opening these decks and extracting slide structures. For the competition we need the deck structure, not the links.

## 5. What is not done

- 8 more papers to reach 30, and full reads of the 7 summarised ones and the 15 snippet-only ones.
- Google Trends alpha application (needs a person to apply with a use case).
- Ad-platform pincode targeting check in India.
- Other public APIs.
- The ChatGPT "Engineering Quality System" session.
- The post-login design review.
- Opening and summarising the decks above.
- Reddit (blocked in the browser pane; search gave vendor blogs).
