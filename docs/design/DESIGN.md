---
name: Scout
version: 1
spec: design.md (Google Labs, alpha)
updated: 2026-12-08
colors:
  paper: "#FAF9F6"
  paper-2: "#F1EFEA"
  rule: "#E6E4DE"
  ink: "#141414"
  ink-2: "#55534E"
  ink-3: "#8C8A84"
  haldi: "#FFC233"
  rani: "#D6195F"
  rani-deep: "#A8104A"
  cream: "#FFF6EA"
  indigo: "#3C5BD8"
  ochre: "#9A6B12"
  forest: "#0B7A5C"
  white: "#FFFEF9"
typography:
  display: "Newsreader Variable (optical sizes), 500, tracking -0.035em"
  ui: "Schibsted Grotesk Variable, 16px base"
  mono: "IBM Plex Mono 400/500 (receipts, timestamps, numbers that are evidence)"
  devanagari: "Tiro Devanagari Hindi, Mukta fallback"
  scale: { xs: 0.8rem, sm: 0.875rem, md: 1rem, lg: 1.25rem, xl: 1.5625rem, 2xl: 1.953rem, 3xl: 2.441rem }
  illustration-only: { micro: 0.7rem, nano: 0.6rem }
radii: { tiny: 4px, control: 10px, card: 14px, surface: 22px, device: 40px, chip: 999px }
motion:
  ease-out: "cubic-bezier(0.23, 1, 0.32, 1)"
  drawer: "cubic-bezier(0.32, 0.72, 0, 1)"
  fast: 160ms
  base: 240ms
---

# Scout DESIGN.md

The tokens above are the values; `apps/web/src/styles/tokens.css` is where code reads them. `docs/design/design-system.md` describes the motion rigs in depth. When they disagree, fix the code to match this file or change this file on purpose in the same PR.

## Overview

**Who:** Meera, who runs a block-print shop in Jaipur and sells on Instagram and WhatsApp. 9:40 pm, on her phone, between orders. Also: a café owner in Bengaluru, a skincare marketer in Mumbai.

**The verb:** Scout listens to her talk about her shop, checks what buyers and rival shops say, and hands back a reel she can post. She never navigates screens to get it.

**The proof:** the reel arrives, and every line in it points to a receipt (a buyer's post, a rival ad, a checked price).

**The ask:** one primary action per view. On the landing page that is **Talk to Scout**.

Two registers, never a third:
- **Paper & Ink** (clarity): hero, receipts, who it's for, roadmap, FAQ. Near-white paper, black type, colour only where it carries meaning.
- **The Set** (story): the scroll story and the closing. A rani-pink stage with paper props and marigold thread.

Technical material (the live architecture board, per-call provider costs) lives on `/how`, not on the landing page.

## Colors

| Token | Meaning | Never |
|---|---|---|
| `paper`, `paper-2`, `rule` | the page, a sunk surface, a hairline | decoration |
| `ink`, `ink-2`, `ink-3` | text, primary action, observations; secondary; tertiary | grey text on a coloured fill |
| `haldi` | the moment she noticed: playhead, capture pin, progress, "new" | a background wash |
| `rani`, `rani-deep` | The Set (the story stage, and the panel the hero demo sits on) | small text on paper |
| `cream` | type and props on The Set | |
| `indigo` | what customers said | anything Scout inferred |
| `ochre` | what Scout inferred (patterns) | anything a customer said |
| `forest` | kept, reused, verified | success confetti |
| `black`, `pure` | shadows and scrims; highlights and sheen | text or fills |
| `stage-shade`, `stage-ink` | shadows and darkest ink on The Set | anything on paper |
| `map-*`, `veh-*` | the warm city map behind the voice screen: map paper, roads, water, vehicles (illustration only) | interface components |

A colour that is not in this table does not fill a large area. Colours inside drawn illustrations (the phone mock-ups, the ad cards) may use their own palette, but never leak into interface components.

## Typography

- Display is Newsreader at weight 500 with tight tracking. A headline is two short lines: a plain line in `ink`, then the same face muted (about 56% `ink` over `paper`; display size only, where 3:1 is enough) on paper; on The Set the second line is italic `haldi`. Never a single italic word.
  <!-- 2026-12-08: the italic rani second line read as a template; the founders' reference sites (nav, headline, product panel, footer) all keep one face and mute the second half. -->
- Accent (2026-12-12, owner: headings needed more warmth and colour): the second half of a key heading may be set in `.accent`, Instrument Serif italic 400 in `rani` ("Scout se poochho.", "with receipts."). Always a whole phrase, never one word, at most one per screen, and never on The Set (it keeps italic `haldi`).
- UI and body are Schibsted Grotesk at 16 px. Body text stops at about 65 characters.
- Mono is for evidence only: receipts, timestamps, counts, prices in a receipt.
- Hindi always renders in Tiro Devanagari (Mukta as fallback).
- Sizes come from the scale. `micro` and `nano` exist only for text drawn inside illustrations.

## Layout

- The first screen on desktop and on a 390 px phone shows the headline and the working demo. On a phone the order is headline, demo, paragraph, action.
- One demo per screen. Never name the same three things three times in one viewport.
- Sections follow the story: notice, say it, Scout checks, change your mind, get the reel. A section that does not move that story belongs on `/how` or in the README.

Signed-in pages (owner review, 12 Dec 2026):
- Use the width. Workflow pages (setup, profile, storyboard) fill the 1120 px column: the step or main content on the left, a live summary on the right (setup's "What Scout knows so far"). A single centred column under a full-width header wastes half the screen and makes the logo look misplaced.
- The header lines up with the page: on 1120 px pages the logo and Sign out sit on the column's edges (`.creative-header.workspace-header`); only the full-bleed voice screen puts them at the screen's corners.
- After sign-in the Research screen is Scout and one question, one window tall. The shop search lives on the home page only (Harsh, 12 Dec night, from a screen recording: the screen should need no scroll and the lookup text is not required; this replaces the same evening's "search first").
- Scout is the only way to start talking: tap the bird. A soft halo breathes behind him and a small bubble points at him ("Tap me and speak", plus "or hold Space" on a computer). No separate talk button or cards: they read as a second feature and look like a bug. One bird per screen; where a search sits beside him, its button is a plain "Look up".
- Edges line up and are measured, not eyeballed: on setup the steps, title, content and Next share the column's edges.
- No sound switch. Scout's sounds are always on and the device's own volume and silent switch decide.
- Wherever Scout asks the owner something, they can answer by typing or by voice in the same place (`AnswerBox`).

## Elevation & Depth

- Cards sit on paper with `--shadow-card`; a lifted or active card uses `--shadow-lift`. No other shadows in interface components.
- The demo window is the only floating object above the fold, apart from the nav pill.

## Shapes

Radii follow hierarchy: surface (22) > card (14) > control (10) > tiny (4); chips are pills; avatars and dots are circles; `device` (40) is only for drawn phone frames.

## Components

- **Buttons:** one primary per view (ink fill on paper, cream fill on The Set). Press feedback `scale(0.97)`. `btn-lg` only for the hero and the closing.
- **Receipt card:** front shows the claim; click flips to source, via, and when. Labelled *Illustration* or *Replay* whenever it is not live.
- **Nav:** one floating pill on `/`, `/how` and `/doubts` (`/` and `/how` share the same tabs, each with a small line icon, and the same footer; owner, 13 Dec): solid `map-paper`, a hairline ring and `--shadow-card`, identical at every scroll position (never transparent, blurred or recoloured over The Set). Inside it, the logo, plain section links with no box around them, and one pill (Sign in). "See the demo" is a plain link. The nav's Sign in + demo pair stays the one two-action exception.
  <!-- 2026-12-12, owner: a header that was see-through at the top and solid further down read as two headers; he asked for one solid floating bar, as venture-backed product sites do. -->
- **Research card:** the shop and where it was read, then the pick beside its numbers, then one ruled column per reason headed by its source (owner, 13 Dec). Numbers are set as type between hairlines; nothing inside the card gets its own box, tint or shadow. Every outside source named on the card and the chart cards under it carries its own mark in the brand's colour, from Simple Icons (`SourceMark`). A source with no published mark gets a plain drawn icon, never an imitation, and a mark appears only where Scout really read from that source. On phones the columns become rows, since every reason has to be seen.
- **Street report (one sheet):** the panels under the answer are entries on one white sheet, divided by hairlines, not separate cards (owner, 13 Dec). No coloured stripes, inner boxes, pills over photos or per-panel shadows. The one bold element is what customers say: each word large (indigo for praise, ink for complaints), a tally stroke per review, and one real review line under it. In bar charts only the shop's own bar is coloured. A list with nothing in it is left out. Styles live in `styles/street-charts.css`.
- **Landing page, what moves** (owner, 26 Dec: they prefer this page to a quieter redesign, so keep all of it): the street map behind the hero with autos, scooters, a bus, cars, cycles and people, leaning towards the pointer and naming nearby roads and shops when it knows them; Scout beside the shop search; the Today / With Scout cards; the interactive hero demo; the two sliding rows of sentences under "No prompts."; and the animated How it works story (`CameraStory` on desktop, `StoryMobile` on phones). Reduced motion stills them.
- **Demo stage:** one hero per page. The demo is the headline's product shot, not a second introduction with its own headline and button. Below the headline and its one action, the hero demo sits as a paper prop on a `rani` panel (The Set), not on the page. Nothing there pretends to be a customer logo, a stat or an endorsement; the only badge is the real "Built for Bharat" one.
- **Footer:** the tagline and three link columns (Product, Company, Resources), a hairline, then the copyright line with the made-for badge, over a band of block-print flowers drawn in code. Only real links; no invented social accounts.
- **How it works:** a section of the landing page, never behind a click. The story is one more pink panel: the page column's width, `surface` radius, the hero panel's dotted rani and glow, held just under the nav while it plays. No scrim or vignette that makes it a different colour from the other panels (owner, 13 Dec).
- **Built with strip:** on the landing page it closes the questions card, and on `/how` it follows the questions: a slow strip of the services Scout really calls (Treg, Gemini, Sarvam, Bolna, Vercel, Supabase and the rest, each with a three-word role). It is the honest answer to a "trusted by" row: no customer logos, no endorsements. Each name sits beside its own mark in `/public/brand/stack/`, all in one ink colour so the strip reads as a set: Simple Icons (CC0) where it has one, otherwise the icon file the service publishes on its own site. Marks are there only to say "we use this", never redrawn or recoloured per brand; a service without a real mark stays in plain type. It drifts at 70 s a loop, pauses under the pointer, and with reduced motion becomes a wrapped static list. Add a name only when the repo calls that service.
- **Business calls:** the landing section for B2B outreach (`/app/outreach`): who to call, what Scout says, what came back. The call sheet uses invented businesses and says so. It states that calls are a rehearsal today (real dialling only to the team's test phones, until TRAI registration), so do not reword it into a promise.
- **Workspace navigation (computers, 1024 px and up):** A 248 px left rail holds the Scout mark, a Talk to Scout card (or a current Talk row while the big Scout is on stage), Findings, Reels, Business calls, Price and stock and Your shop (demo visitors drop Business calls and Price and stock), plus the Replay badge and Account row (or demo strip with Sign in) in the footer. The rail replaces the page header except where Research keeps its page-level controls, and stays during a live call. Between 641 and 1023 px, the phone tab bar stays centered at 560 px. One `AccountMenu` dialog serves every width: a bottom sheet below 1024 px, a 360 px card beside the rail at 1024 px and up, or under the top-right header on `/app/account`.
- **Phone tab bar (640 px and below):** Findings, Reels, Scout, Calls, Shop; a demo visitor gets Findings, Reels, Scout, Shop, Sign in, in five even slots. White with a top rule, 62 px of 75 px targets plus the bottom safe area, the current tab in `ink` and the rest `ink-3`. Scout is a 72 px disc raised out of the middle slot: it starts the call on Research, and from anywhere else opens Research and starts it there. Where the big Scout is on stage there is no disc and the label reads "Tap Scout": one dock, one bird, so a page does not add a second one on phones. Nothing is locked: Reels with no research lists the saved reels, or offers "Talk to Scout" when there are none. Price and stock opens from Shop and keeps Shop current. The bar leaves during a call and while the keyboard is up, and is not on setup, sign in or public pages. Pinned buttons and the last thing on a page clear both the bar and the disc. Labels turn Hindi when the app already shows this owner Hindi.
- **Sign in** (`app/SignIn.tsx`): Scout (the way home), one line, then Google's dark button as the one primary, with email and the demo as text links. Email swaps in place as a history entry, so Back returns. Errors sit next to what failed; the confirmation notes sit under the title. Fields use the darker `ink-3` border. From 900 px the block-print picture, labelled *Illustration*, takes the left half; narrower screens never download it. The Google button follows Google's branding rules (its colours, its G, Google Sans, both hosted here). There is no password reset, so no link for one.
- **Phone account:** a 44 px button with the shop's initial at the top right opens a bottom sheet: workspace (switch, rename, remove with a confirm), what Scout remembers, manage workspaces, sign out. It is a modal dialog: focus stays inside, Escape and Close return it to the button. A demo visitor has no account button; their header strip says Demo, the shop and read-only, and Sign in is in the bar. On a computer the Sign in stays in the header.
- **Talk screen (Research before a thread; Figma P01, P02, D01):** "What will you sell this week?" over the city map, with Scout as the mic on his haldi halo, a bubble above him, then "Type instead", "Show a reel" (only where the browser can share a screen) and the language line. One language at a time: the owner's chosen or workspace language, and the tab bar follows it. No text box until "Type instead". Phones get a "Past searches" pill; wide screens put "From last time" and "Try saying" beside Scout. The screen never scrolls and Scout takes the height that is left.
- **Typing (P04):** its own screen: a back button, Scout's one-line greeting, the examples as a swipe row and the box with a round send. Links, pictures and voice options stay as quiet lines under it.
- **Live call (P03, D02):** talking to Scout is one live call, like a phone call: he answers within a second in the language the owner just used, can be interrupted, and starts the research himself the moment the owner says what to promote. He never reads the request back or waits for a "yes" (Harsh, 13 Dec: "it is not at all smooth"). The screen shows the state and time on the line, the owner's words and Scout's, Scout with his rings swelling with the voice, and one button, "End call". Wide screens put the words in a panel beside him with what has been found so far. Once he has said what he found, the call ends on the research itself and never jumps ahead (Harsh, 13 Dec, from a screen recording).
- **Calls that start by themselves:** tapping Scout on another tab opens the talk screen and tries once. If the browser refuses the mic or sound without a tap there, Scout stands ready with "Tap Scout to start talking", not an error. Refresh, Back, shared links and the demo never start a call. Every tap on Scout does something visible.
- **Searching and trouble (P05, P08):** a new research shows Scout working, the request and each kind of search as it lands, with "Stop". A partial result, a failed call and a missing microphone each get one plain screen: what happened, one button to try again, one quiet way on.
- **Findings (Figma P06, P07, P35, P31-P33e, D03, D20-D24; step 3, 26 Dec):** the page leads with one large sentence and never more than the evidence supports: this week's pick (only weekly-move research has one), else Scout's first conclusion with its "Inferred" or "Hypothesis" chip and source count, else the search's own name. Under it sit three quiet tools: Past searches, Revision N (History), and Export, each opening a sheet (bottom sheet on phones, right-hand drawer on wider screens; from 1024 px up Export is a small card under its button) instead of a sidebar or side inspector. Past searches lists saved searches with New search and never claims there are none before loading finishes (and is also offered on the talk and mic/call problem screens). History lists revisions newest first, spelling out the open one with what was said, what changed, scope and run receipt, while older revisions open read-only until brought back. Export offers the creative brief (Google Docs when connected, or Markdown) and the Obsidian vault zip, with loading, fallback, error and demo states, and drops late results if the owner switches search. Below the tools sit a segmented tab per kind of source (Customers, Ads, Searches, Prices) with counts, and one white receipt card per finding, led by the source's mark and name (`SourceMark`), saying live or replay; blue names a customer, ochre names Scout. Conclusions that are not the headline follow the cards. Phones have one column, the receipt as a bottom sheet and one primary pinned above the tab bar; where the findings have 880 px or more the list, the receipt in full and the next step sit side by side. Thin evidence or a weekly-move question puts "Ask again" or "Answer Scout" first, with "Create storyboard anyway" as a text link. Once the owner picks their own product the reel button gives way to "Search again with this". Nothing found is one plain screen. A saved weekly move shows its full card and street report. "Change something?" and "What Scout searched" stay quiet under the findings. An old revision is read-only until brought back. The demo offers no write.
- **Voice guide (role screen, business setup, loading and the three steps):** Scout speaks first, in Hindi unless the owner picks English, and works the screen: it taps the spoken role, types a name only when it heard it clearly (otherwise it asks them to type), and lights one box at a time (`.is-lit`, a rani ring with two beats, then still) as it asks for it. It presses the form's button only when the owner says yes, and keeps talking through the loading screen. On the three steps a pill beside the step's number starts it, and while it talks its words sit in a box of one height under that line; it explains what the step shows (the pin, the ratings and the nearby shops from numbers only, never review text), lights the part it means, and moves on only on the owner's word. It may type a dictated mobile number, but ticking consent and pressing Call my phone stay the owner's, and it hangs up while the interview call runs. One pill starts and ends it; ending it keeps it off for the tab. While it talks the bubble keeps one fixed box showing the newest lines.
- **Setup** (`jkja64Mdz1B6f6aAzh7pKa`, P10 to P16 and D06 to D09b): first the role (three ruled rows), then "Which shop is yours?" (a name and area, or a Maps link, or a website; a name alone is looked up and confirmed before anything is made). Scout is a small bird in a ring with its words in a white bubble. While the shop is read, nothing is ticked off before the server answers. Then three steps, one on screen at a time, under three progress bars that also go back and forward: pick up to three photos (the best seller leads; with none picked the button says "Next, without photos"), take the call (number, consent and **Call my phone**, which stays grey and says why until it can be pressed; "Talk here instead" and "Skip the call" are links), then check the details as ruled rows with **Edit** on each, and "Yes, this is my shop". The action sits at the bottom of a phone screen with the way back under it. On a computer, "What Scout knows so far" sits beside the photos and the call, and the check uses both columns. Phones show what Scout will ask only during the call.
- **Setup (the shop's street):** setup reuses the home page's report sheet, one column wide, so a new owner sees what Scout found before confirming it: step 2 (the call) has what customers say and the Google review chart; step 3 (Is this right?) has a map of the address, who is around, and the web pages that name the shop. Step 1 keeps to photos. A panel with nothing found is left out, with no empty state and no loader, and setup never waits for one (owner, 13 Dec).
- **Business profile / Shop** (redesign step 7, Figma P23, D13): "Your shop" leads with the business name, Confirmed/Not checked yet pill, category, city and rating, then the three photo slots (best-seller leading, Shopfront, Inside) with pick-for-reels and upload/find actions. Business details are dashed rows inside one white card on phones (with chevrons) and a two-column grid of white tiles on computers (with underlined Edit); each field shows where it came from, inline editing sends only the single changed field (preserving city on address edits and never touching other lists), and a zero price is never shown. Customer quotes sit as receipt cards under "What customers say" (beside the details on computers, below on phones), followed by the phone tools card (Business calls, Price and stock offer, Scout's memory), the interview, who buys from you, your shop and street, and Scout's memory. Read-only demo hides editing and owner tools.
- **Business calls** (redesign step 7, Figma P25, P26, D15): no band. "Who should buy from you?" over chips for kinds of business, then "Where" and "How far" as dashed rows. One step shows at a time (Find, Shortlist, Script, Rehearse); the step row appears once there is a search to go back to. On computers "What Scout will say" sits beside the search, labelled as an example until a business is picked. Results are three counts (interested, later, no) and a card per call that says when the business is invented and the call simulated; on computers the chosen call reads beside the list, on phones it opens in the card. The page keeps saying the calls are simulated. The real phone test stays under the script.
- **Price and stock** (P27, D16): "What arrived today?", the mic (it fills the item name), then four facts as rows on phones and tiles on computers, each with Edit. The WhatsApp message, its language, the approval tick and Open WhatsApp sit in one card; the number checks and the dropped approval on any change are unchanged.
- **Feed and business page** (P28, P29, D17, D18): on a phone the reel fills the screen with the Scout feed pill, a round sound button and one white card holding "Make your reel"; on computers the card sits beside the reel. With reduced motion the video's own controls play it and the card stays above them. A business page is the avatar, name, bio and a grid of reels, with "Make your own reel" pinned on phones.
- **Phone page bar:** the mark, the page's name, a replay chip where the data is replay, the account button. A page's one primary action is pinned above the tab bar and leaves the pin while the keyboard is up.
- **Storyboard** (Figma P17-P22, D10-D12b): the reel is a shot list, one card per shot with its picture, time, spoken line, what it shows and where the line came from. A card opens in place for the receipts and its one change, a missing picture. One button makes the next step (the pictures, then "Create reel"); on phones it is pinned above the tab bar, on computers it sits in the side column. Making the video shows the snake game (it plays itself until the owner takes over; with reduced motion it waits to be started). The finished reel has share, download and the lines' sources; a failed one has one screen with "Try again". The preview, checks and creative brief fold away under the list. Saved reels are a grid on the Reels tab (`/app/storyboard#generated-reels`), not on the profile.
- **Hero demo:** four steps (Say it, Scout searches, Change your mind, Get the reel), auto-advancing, paused by any touch. Empty columns say what will land in them.

## Do's and Don'ts

Motion:
- Do ease entrances out; never ease in. Hover and click responses stay at 280 ms or less. Scroll-story beats and reveals of large elements may run longer, and say so in a comment.
- Do give every loop a reduced-motion path that still tells the whole story.
- Don't animate anything a person does dozens of times a day.
- Don't let a stage that plays by itself move anything outside it. Give every state of the hero demo the same box: reserve the full sentence before it is typed, keep cards that haven't arrived in place but invisible, and stack alternative chip sets in one grid cell. Layout shift on the first screen should stay under 0.01 at 390 and 1440 px.
  <!-- 2026-12-04: measured CLS 0.13 at 390 px; the demo grew from 485 to 1,083 px and pushed "Talk to Scout" down as people reached for it. -->
- Do lay out a board of columns as a swipe row on phones, with the next column peeking in, instead of stacking it into a tall page.
- Don't put two buttons side by side. Each view has one button; a second action is a `.text-link`. The nav's Sign in + demo pair is the one exception. (Checked: `banned:two-button-row` in `config/taste.json`.)
  <!-- 2026-12-04: the hero and the closing each had a filled and an outlined button; "a hero with two buttons" is on the field's banned lists. -->
- Do keep the one action on the first phone screen: on phones "Talk to Scout" sits right under the headline, before the demo.
  <!-- 2026-12-04: at 390 px the action was about 1.5 screens down, below the demo and the paragraph; Scout's buyer is on her phone. -->
- Don't put a small label above a heading (an eyebrow) or number cards that are not a sequence; the heading says it alone.

Perception (why the rules above work):
- People judge a page's look within about 50 ms, mostly from its visual complexity and how typical it looks for its category. Keep the first screen simple and readable, then surprise inside the demo.
- Make it new enough to notice but familiar enough to read at once ("most advanced, yet acceptable").
- Motion that starts pulls the eye; motion that keeps going stops pulling it. Start one thing moving per screen, at the moment it matters.
- People remember the most intense moment and the end. The peak is the reel arriving; the end is the closing CTA. Spend polish there.
- Curiosity is a gap between what someone knows and what they want to know. Open the gap in the headline ("Get a reel that sells.") and close it in the demo.

Uploads:
- Take any image or video (`image/*,video/*`), compress in the browser before anything is sent, and refuse PDFs, documents and SVGs with a plain sentence before reading them. The server checks the bytes again.

Copy:
- Do write in sentence case, with active verbs and the seller's words. Written UI is English or Hindi, never mixed (use `<Bilingual>` for both); Scout's spoken lines may be Hinglish (owner rule, 12 Dec 2026).
- Do price in ₹ on the landing page. Provider costs in US dollars appear only on `/how`, labelled as billed.
- Don't put a number on the page without a source in code, a test or the live `/v1/stats`.
- Don't present replay or illustration as live.

Check every UI change with `python3 scripts/css-audit.py 'apps/web/src/styles/*.css'`, a layout-shift measurement while the hero plays, and screenshots at 1440 and 390 px. Budgets: colour literals ≤ 40 outside token definitions (today 120, down from 242: the largest debt is the drawn illustrations' own palette), font sizes ≤ 12, radii ≤ 18.
