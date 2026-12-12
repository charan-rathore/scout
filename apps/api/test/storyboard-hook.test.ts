import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MemoryStore, Rewind } from "@scout/rewind";
import { ReplayProvider, type ReplayFixture } from "@scout/research";
import { Storyboard, type InvestigationView } from "@scout/contracts";
import { createReplayTools, type OnboardingFixture } from "@scout/onboarding";
import { buildApp, MemoryCaptures } from "../src/app.js";
import { MemoryStoryboardImages } from "../src/storyboard-images.js";

const research: ReplayFixture = JSON.parse(readFileSync(new URL("../../../packages/research/fixtures/synthetic-sunscreen.json", import.meta.url), "utf8"));
const sample: OnboardingFixture = JSON.parse(readFileSync(new URL("../../../packages/onboarding/fixtures/sample-business.json", import.meta.url), "utf8"));

const H = (p = "hook-shop") => ({ "x-scout-project": p });

async function reel() {
  const images = new MemoryStoryboardImages();
  const app = await buildApp({ rewind: new Rewind(new MemoryStore()), provider: new ReplayProvider(research), captures: new MemoryCaptures(), storeKind: "memory", onboardingTools: createReplayTools(sample), replayCreativeSample: true, storyboardImages: images });
  await app.inject({ method: "POST", url: "/v1/business/profile", headers: H(), payload: { link: "https://masalaandco.example/" } });
  const first = (await app.inject({ method: "POST", url: "/v1/investigations", headers: H(), payload: { text: "find similar sunscreen ads", idempotencyKey: `hook-${Math.random().toString(36).slice(2, 12)}` } })).json() as InvestigationView;
  const inv = first.investigation.id;
  for (let i = 0; i < 200; i++) {
    const v = (await app.inject({ method: "GET", url: `/v1/investigations/${inv}`, headers: H() })).json() as InvestigationView;
    if (v.run && v.run.status !== "running") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  const res = await app.inject({ method: "POST", url: `/v1/investigations/${inv}/storyboard`, headers: H(), payload: {} });
  const board = Storyboard.parse(res.json());
  const swap = (option: number, headers = H(), id = board.id) => app.inject({ method: "POST", url: `/v1/investigations/${inv}/storyboards/${id}/hook`, headers, payload: { option } });
  const saved = async () => Storyboard.parse((await app.inject({ method: "GET", url: `/v1/investigations/${inv}/storyboard`, headers: H() })).json());
  return { app, images, inv, board, swap, saved };
}

describe("choosing another opening", () => {
  it("swaps the first shot, saves it, and remembers the owner's choice", async () => {
    const { app, board, swap, saved } = await reel();
    expect(board.hookOptions).toHaveLength(2);
    expect(board.otherIdeas).toHaveLength(2);

    const res = await swap(0);
    expect(res.statusCode).toBe(200);
    const changed = Storyboard.parse(res.json());
    expect(changed.id).toBe(board.id);
    expect(changed.shots[0]!.voiceover).toBe(board.hookOptions![0]!.voiceover);
    expect(changed.shots.slice(1)).toEqual(board.shots.slice(1));
    expect(changed.hookOptions![0]!.voiceover).toBe(board.shots[0]!.voiceover);
    expect(await saved()).toEqual(changed);

    const book = (await app.inject({ method: "GET", url: "/v1/memory/pages", headers: H() })).json() as { pages: Array<{ markdown: string }> };
    const all = book.pages.map((p) => p.markdown).join("\n");
    expect(all).toContain("Chose another opening for the ad");
    expect(all).toContain(`Opens with: ${changed.shots[0]!.voiceover}`);
    await app.close();
  });

  it("refuses an option that is not there, a bad body and another account's reel", async () => {
    const { app, board, swap, saved } = await reel();
    expect((await swap(2)).statusCode).toBe(404);
    expect((await swap(7)).statusCode).toBe(400);
    expect((await swap(0, H("someone-else"))).statusCode).toBe(404);
    expect((await swap(0, H(), "sb_nothere")).statusCode).toBe(404);
    expect(await saved()).toEqual(board);
    await app.close();
  });

  it("is closed once a picture exists, since it was drawn for the first opening", async () => {
    const { app, images, board, swap, saved } = await reel();
    const key = { projectId: board.projectId, storyboardId: board.id, shot: 2 };
    expect(await images.save(key, (await images.claim(key))!, { mimeType: "image/png", bytes: Buffer.from("x") })).toBe(true);
    const res = await swap(0);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.message).toContain("already has pictures");
    expect(await saved()).toEqual(board);
    await app.close();
  });
});
