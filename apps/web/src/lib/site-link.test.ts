import { describe, expect, it } from "vitest";
import { looksLikeSite } from "./site-link";

describe("a typed link must look like a website", () => {
  it("accepts shop sites and Maps links", () => {
    for (const ok of ["ajantasweets.com", "www.fabindia.com", "kirana.co.in", "meera.shop", "https://maps.app.goo.gl/vsKyVYEAn8jbN66p7", "https://my.weird.tweets", "share.google/AbC123"]) expect(looksLikeSite(ok)).toBe(true);
  });
  it("rejects words that only happen to contain a dot", () => {
    for (const bad of ["agenda.tweets", "hello", "my shop.com", "notes.todo", ""]) expect(looksLikeSite(bad)).toBe(false);
  });
});
