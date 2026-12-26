<p align="center"><img src="apps/web/public/favicon.svg" width="84" alt=""></p>

# Scout

**Bolo. Scout banayega.** Everyone helps a kirana count money. Scout helps it make money.

A shop owner says what's on their mind in Hindi, Hinglish or English. Scout studies their street, picks **one thing to promote this week**, shows why, and turns it into a reel they can post.

[**Try it with any shop**](https://scout-cloud.vercel.app) · [Pitch deck](docs/deck/Scout-Round2-Deck.pdf) · [How it works inside](docs/architecture/architecture.md) · [Run it](#run-it)

Finalist, Scaler × Wispr Flow *Build for Bharat*, December 2026.

![Scout's home page: "Grow your shop. Start with your street." with one box for a shop name and a bird you tap to talk](docs/assets/screens/home.jpg)

## The problem

Small shops have apps to bill, design and schedule. All of them assume the owner already knows what to promote, to whom, and when.

- **Deciding is the hard part.** In a study of 60 micro firms, 70% rarely or never post. They blamed time and know-how, not budget.
- **Their best selling points stay hidden.** One owner shows oil and rice priced below the delivery apps, then says these things never reach the customer.

[Sources and the full evidence](docs/product/evidence.md)

## What Scout does

| The owner says | Scout does |
| --- | --- |
| *"Meri mithai ki dukaan hai Jaipur mein. Iss hafte kya bechun?"* | Finds the shop and its rivals, reads what customers praise and complain about, and suggests one move with its reasons. |
| *"Actually, only under ₹500. Keep the customer research."* | Redoes only the part that depends on price. The rest is reused for free. |
| *"Isse reel bana do."* | Writes a storyboard from that evidence and the shop's own photos, then makes a captioned reel with a Hindi voice-over. |

![The journey in ten steps: the owner speaks, Scout understands, learns the shop, studies the market, picks this week's move, writes the storyboard, makes the reel and remembers](docs/assets/diagram/scout.png)

## What makes it different

- **One decision, not a dashboard.** Charts are there as proof, never as the product.
- **Every claim opens its source.** A hunch is called a hunch, and sample data is never shown as live.
- **A change of mind is cheap.** Each correction is a new version, like Git for what you said. You can go back to any of them.
- **The owner stays in charge.** Nothing is posted, sent or charged without a clear yes.

## How it's built

A React app talks to one Fastify API. Models suggest, fixed rules decide, and every paid call has a price and a limit before it runs.

![How it fits together: the web app, Scout's API with listening, research, memory and rendering, and the services behind it](docs/assets/diagram/architecture.png)

**Built with** Sarvam, OpenAI Realtime, Bolna, Treg, Gemini, Supabase, Cloudflare R2 and FFmpeg. [What each one does](docs/architecture/integrations.md)

## Run it

No keys needed. It starts with labelled sample data.

```bash
git clone https://github.com/charan-rathore/scout.git
cd scout
docker compose up --build
```

Open [localhost:8080](http://localhost:8080). For live data or development, see [run locally](docs/operations/run-locally.md).

## Look deeper

| | |
| --- | --- |
| **The code** | [Repository layout](docs/repository.md) · [Request, start to finish](docs/architecture/request-lifecycle.md) · [HTTP API](docs/architecture/http-api.md) · [Accounts and storage](docs/architecture/accounts-and-storage.md) |
| **The product** | [What an owner can do today](docs/product/surfaces.md) · [Personas](docs/research/2026-12-06-personas-and-journeys.md) · [Current status and what isn't shipped](docs/operations/status.md) |
| **Contributing** | [Guide](.github/CONTRIBUTING.md) · [Decisions and direction](docs/direction.md) · [Design rules](docs/design/DESIGN.md) · [All docs](docs/README.md) |

Built by [Charan Rathore](https://github.com/charan-rathore), [Harsh Sinha](https://github.com/harshsinha-12) and Dhruv. [MIT](LICENSE).
