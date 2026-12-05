# Who else is in the room: Build for Bharat competition map

Snapshot taken 2026-12-05. Rerun with `python3 scripts/research/competition_map.py docs/research/competition` (needs an authenticated `gh` and network access to `raw.githubusercontent.com`). GitHub search results drift, so the raw search output is kept beside the table.

## Method

1. 20 GitHub repository searches (listed in the script), deduplicated by `owner/name`: 441 repositories.
2. Kept only repositories whose name, description or README opening names this event: Wispr, or "India Runs on Voice", has to appear. That excludes ONDC's 2024 "Build for Bharat", which shares the name. Four repositories found by hand were added as seeds and are marked in the script. Kept: 268.
3. Each kept repository gets the first matching keyword rule, in a fixed order (the script has the rules). Counts sum to 268.
4. Keyword rules over-match, so every repository the rules put on the demand side, plus every README that mentions reels, Instagram, marketing, promotion, posters, Google Maps or competitors, was read by hand. That review is the table below; the keyword counts are only a rough picture of the field.

Finalist status of any repository below is **unknown**: no official list is public. Selection is not inferred from anything here.

## Keyword pass (rough)

| Class (first matching rule) | Repos |
| --- | --- |
| operations: ledger, khata, bookkeeping | 57 |
| health | 52 |
| operations: inventory, orders, billing, sales calls | 45 |
| civic, government, legal | 32 |
| finance: credit, loans, schemes, tax | 23 |
| demand: listings, catalog, selling online | 19 |
| education, literacy | 18 |
| other | 11 |
| demand: reels, video, marketing content | 8 |
| agriculture | 3 |
| **Total** | **268** |

## Read by hand: projects on the demand side, or near it

"Observed" means read in the repository (README and, where noted, code). Nothing here was run.

| Project | What it does (observed) | Relation to Scout | What we learn |
| --- | --- | --- | --- |
| [One Take Reel](https://github.com/Ayushbajpai19/one-take-reel-bharat) | Voice note, filmed take or script in Hindi/Hinglish/English becomes an edited 9:16 reel (whisper.cpp, Claude edit plan, Sarvam voice, Remotion). Edits switch on and off without re-running AI. A live product started 27 Sep 2026; payments live 22 Oct (README). Round 2, livelihoods theme. | **Direct** on the deliverable. It assumes the owner already knows what to say; no business research, reviews or local market in the README or code (searched). | Its editor is more mature than ours. Do not pitch Scout as voice-to-reel. Payments enabled says nothing about revenue. |
| [Speak2Sell](https://github.com/Tharnikaa/Speak2Sell) | Women-led micro-enterprises and SHG artisans describe a product by voice; Gemini extracts details, coaches the photo, writes marketplace listings and WhatsApp captions; publishing is simulated. | Adjacent: selling online, not local demand. | A very clear user and accessibility story, the kind judges remember. |
| [KalaSetu Vaani](https://github.com/saikrishnagopalveluri/kalasetu-vaani) | Artisans price, list and share a piece by speaking (Telugu, Hindi, English), with a WhatsApp or Instagram caption; corrections by voice. Live demo linked. | Adjacent. | "Change by voice" is now table stakes, not a differentiator. |
| [BolCatalog](https://github.com/uttejkaramala/BolCatalog) | Voice catalog, kitchen prep board and WhatsApp order assistant for home bakers, cloud kitchens and tailors. | Adjacent, and in Scout's likely first segment (bakers). | Home bakers' pain as told here is order chaos, not marketing. Worth checking with real bakers. |
| [BusinessDost](https://github.com/Ramp1024/businessdost) | Listens to a customer's call on speakerphone, extracts the need in mixed languages, suggests products and prices from inventory, logs missed demand; no audio stored. Rules fallback without keys. | Adjacent: voice inside a sales moment. | "Missed demand" is a sharp, measurable outcome. Products and prices only from rows, never invented. |
| [Kirana Saathi](https://github.com/Shivyoddha/kirana-saathi) | Turns owner-controlled conversation clips into purchase signals, stockouts, praise and price concerns, each linked to the words that support it. | Adjacent: customer-language insight, from the counter rather than reviews. | The same "every observation links to its words" principle as Scout's evidence board. |
| [Vidhura](https://github.com/CalyirexTechnologies/vidhura) | One app for billing, customers, marketing, ads on bills and screens, expenses, staff and stock, with an AI manager. | Adjacent: marketing is one module of many. | Breadth reads well in a README and is hard to demo in 3 minutes. |
| [Archana AI](https://github.com/Akash1070/Archana-AI) | Multilingual voice receptionist for service businesses, live demo on GitHub Pages. | Adjacent: answers enquiries, does not create them. | |

None of these READMEs describes reading the business's Google reviews, comparing it with nearby rivals, or deciding what to promote. That is the gap Scout can own, and it is narrow. Commercial tools already cover parts of it: Birdeye benchmarks reviews against up to five competitors; Predis analyses competitors' Instagram; SOLO by Interakt runs an AI marketing teammate for home bakers, boutiques and salons from ₹2,000 a month. See the team doc for the commercial comparison.

## Files

- `repos-2026-12-05.csv`: every kept repository with its keyword class.
- `raw-search-2026-12-05.json`: the unfiltered search results.
