# Round 2 submission checklist (one submission only)

| Field | Value |
|---|---|
| This build is | An extension of my Round 1 idea (Scout) |
| Project name | Scout |
| Theme | Livelihoods and small businesses |
| State | *(owner to choose: where the team is based)* |
| 1 · Code | https://github.com/charan-rathore/scout (public). One command: `docker compose up --build` → http://localhost:8080, no keys needed (replay mode, labelled). |
| 2 · YouTube demo | ≤ 3:00, public or unlisted. Script and recording setup: `docs/demo.md`. Check it plays while signed out. |
| 3 · Pitch deck (PDF) | `docs/pitch/scout-pitch-deck.pdf` (10 pages; problem, users, how it works, proof, dependencies, economics, launch plan). Source: `docs/pitch/deck.html`. Rebuild: open the HTML in Chrome and print to PDF at 1280 × 720, or the Playwright snippet in the commit that added it. |
| 4 · Live link | https://scout-cloud.vercel.app (check `/v1/health` before submitting) |

Before pressing submit
- [ ] Repo is public; `docker compose up --build` starts on a clean machine without any `.env` (verify on a machine with Docker; the agent sandbox has no Docker daemon).
- [ ] The video says once whether it shows live or replay data, and stays under 3:00.
- [ ] The deck PDF is under 10 MB (it is about 0.2 MB).
- [ ] The live link opens and a replay or live journey completes.
