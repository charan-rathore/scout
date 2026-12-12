# Scout on a weak signal, or none

Many kirana owners are on patchy 3G, 2G or no data at all. Scout must still answer. The plan is four tiers, each
falling back to the next; tier 3 ships now, tiers 1 and 2 reuse what the repo already has.

| Tier | Network the owner has | How Scout reaches them | Status |
|---|---|---|---|
| 1 | No data, any phone (even a feature phone) | **Missed call → Scout calls back.** The owner gives a free missed call to Scout's number; Scout calls back (Bolna voice agent, Hinglish), asks the shop name, reads the street report and says this week's move. An SMS with the one-line move follows. | Bolna outbound calls exist (`apps/api/src/bolna.ts`, "Call Scout" on the roadmap). Needs a missed-call number (Exotel, Knowlarity or MyOperator: webhook to a new `POST /v1/phone/missed`) and TRAI registration before real dialling. Voice agents cost about ₹4–6 a minute in India (CallMissed, Qcall pricing, Oct–Nov 2026). |
| 2 | 2G data, WhatsApp | **WhatsApp voice notes.** The owner sends a voice note ("meri dukaan Ajanta Sweets, Bareilly"); Scout transcribes it (Sarvam), runs the report and replies with a short voice note plus one image card. WhatsApp voice uses Opus at about 40 KB a minute and works on 2G. | WhatsApp third-party Agents (beta) noted in `docs/research/2026-12-10-...`; or the Cloud API via a BSP. Not built. |
| 3 | Patchy 3G/4G web | **A light page that keeps working.** Voice uploads at 16 kbps Opus (a 10 s turn ≈ 20 KB); steps stream as small server-sent events; the last answer is kept on the phone and shown when the signal drops; Scout asks again by itself when it returns. Images load lazily and the text answer comes first. | **Shipped** (this branch). |
| 4 | No network at all | **What Scout already knows, on the phone.** The last answer and the Maps-link guide work offline; the question is queued and sent when the phone is back online. | Last answer shipped; queued questions and an installable app (PWA with a service worker) are next. |

Design rules (from the onboarding research, `docs/research/2026-12-11-...` §6):
- Voice for conversation, taps for decisions (Avaaj Otalo, CHI 2010): on a call, "1 dabaiye" to confirm the shop.
- Every answer ends in one action the owner can take without data: a WhatsApp status they can post later, an SMS.
- Never require a Maps link; the shop name and area are enough on every tier.

What to build next, in order: the missed-call number and callback (biggest reach; reuses Bolna), then WhatsApp voice
notes, then the service worker and queued questions.
