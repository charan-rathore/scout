# Voice-first finale slice — 8 Dec 2026

Decision from Charan/Harsh's Hindi meeting: voice input/output, simple onboarding, deterministic backend, local context and WhatsApp/reels. Computer use is low priority. This is an appendix to direction.md, not a replacement for it.

## Demo contract
1. Public page: centered name + area search, one recommendation, receipts and limits. No sign-in for preview. Search is not proof of ownership.
2. After login, Scout asks own shop vs client, then shop name and area. Tap/keyboard to activate; no background wake-word recording. Browser speech or Wispr Flow dictation into focused text, read-back, explicit match confirmation. Manual link fallback for ambiguous/unlisted shops. Existing workspace and deep links must survive. Existing consented Bolna interview follows profile creation; no auto-dial, no claim of live streaming before verified.
3. Owner says what arrived, pack size, sell price, available quantity, minimum contribution, pickup/delivery terms, expiry. Scout reads back only the numbers and asks for missing facts. Owner corrects via Rewind; price edits invalidate approval.
4. One actionable message to opted-in regulars who asked for that product; no scraped phone numbers. Example (illustrative): same 500 g paneer ₹190 here vs ₹202 elsewhere, ₹12 item-price gap, observed at same location/time, pickup only. If competitor price isn't independently checked, omit the comparison and state only own price. Don't claim cheaper overall unless fees and conditions match.
5. Owner approves exact draft; WhatsApp share link first (owner chooses recipient and taps send). Real delivery requires a connected Business number, approved marketing template when applicable, verified webhook, opt-in and opt-out. Inbound buttons: Reserve / Not now / Stop offers. No native poll dependency. A reply is an inquiry, not a sale; owner confirms fulfillment and contribution. Use a labelled fixture for anything not connected.
6. Reel optional for discovery: use actual shop footage with consent and cited hook; do not wait for video to finish to show price card.

## PRICE-01 implementation boundary

Draft UI `/app/offer` supports owner-entered product (voice or text), price, cost, stock, expiry, optional owner-checked item comparison, exact-message approval and WhatsApp chat picker. It does not save the draft, reserve stock, verify competitor data, send or measure delivery. Tests cover price arithmetic and stale/invalid comparisons. Real phone and CI verification pending.

## Backend contracts (proposed, not shipped by ENTRY-01 or PRICE-01)
- Offer: tenant, SKU/brand/pack, price in integer paise, cost and variable fulfillment cost, stock, validUntil, owner confirmation, revision.
- Comparison: exact SKU and pack, serviceable location, timestamp, source, item price, fee basis, freshness. Unknown or expired -> no comparative claim. No unauthorized scraping of quick-commerce apps. Owner-supplied screenshot is a labelled observation, not a live API.
- Demand signal: customer pseudonymous ID, opt-in purpose/channel/time, item asked, last contact, expiry; no inferred sensitive attributes. Rank recent requests ahead of generic promotions. Reserve stock atomically, deduplicate webhook message IDs and send attempts. Never equate accepted provider request with delivered or paid.
- Approval: hash of offer revision + recipient scope + message + expiry; recheck stock, consent, contribution, freshness and budget at send. Explicit approval after read-back. Rewind may invalidate draft but cannot unsend.
- Metrics: qualified inquiries, confirmed orders, fulfilled orders, contribution net of campaign and delivery, opt-outs; 20% holdout only once sample is large enough, no causal claim from a single demo.

## Provider decisions
Treg (the meeting's “track”): existing local search/ad/review pipeline, use bounded calls, cache by place and freshness, do not assume posting access or price from a single unit quote. Confirm provider endpoint, OAuth scopes and billable unit before using. Google Places or OpenStreetMap/Overpass for candidate discovery (not equivalent review coverage; attribution and provider terms apply). Existing Sarvam/browser voice and Bolna web interview; Wispr Flow keyboard dictation is a real fallback, embedded SDK/wake word needs documented access. No general browser automation in P0.
WhatsApp: [Meta Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/), [business messaging policy](https://business.whatsapp.com/policy), [interactive messages](https://developers.facebook.com/docs/whatsapp/guides/interactive-messages). Verify current Cloud API docs rather than copying old On-Prem examples. Coexistence availability and template approval are dependencies, not assumed. Use reply buttons/Flows only where permitted. No live sends in this PR.

## Competition and design
[Official event](https://hackos.scaler.com/wispr/) confirms Dec 13 finale. [Organizer press release](https://www.business-standard.com/content/press-releases-ani/scaler-and-wispr-flow-launch-india-runs-on-voice-a-nationwide-hackathon-to-build-voice-first-solutions-for-bharat-126111800911_1.html) states top 1,000 teams advance, not actual attendance. [Ashwin post supplied by Charan](https://x.com/SoumikBaksi/status/2127751949856784444) inaccessible in web lookup; supplied transcript only: Tamil patient, clinician, two buttons, read-back and escalation. Transfer the interaction lesson (one action, language, read-back, visible result), not medical claims. Backdoor screenshot: centered single task, calm whitespace, no copying decorative logos. Keep Scout Paper & Ink, one semantic accent, actual motion poses later. See competition/README.md for earlier field work.

## Acceptance before merge/demo
CI green; screenshots 1440/390 and reduced motion; no FAQ overlap; anchor navigation; denied mic and typing; wrong shop and replay refusal; duplicate create retry; account role/legacy links; real Hindi/Hinglish microphone, Bolna consent and early stop, actual profile read-back; price mismatch/stale/negative margin tests; Android/iOS share. No live credentials or browser execution available in this connector session. Freeze by 11 Dec; cut automated send, native polls, computer use and new skater rig if not proven. 
