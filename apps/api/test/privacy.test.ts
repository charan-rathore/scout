import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * This repository is public. Prose files (plan, docs, README, env examples) must not carry a real person's phone number: the owner's number
 * was once committed to docs/plan.md to explain who a call is *to*, which needs no number at all (AGENTS.md: never commit private data).
 * Placeholders that are obviously not real are allowed.
 */
// Separators (space or hyphen) are allowed between any digits of the number, not only after the country code: "+91 98123 45678", "98123-45678".
// The lookarounds stop it matching inside longer digit runs, dates, ids or decimals, and a number that continues after a separator is not cut short;
// a full stop or comma right after a number (end of a sentence) is fine.
const PHONE = /(?<![\d.-])(?:\(?\+?91\)?[\s-]?)?[6-9](?:[\s-]?\d){9}(?!\d|[.\s-]\d)/g;
const PLACEHOLDERS = new Set(["9876543210", "9999999999", "9000000000", "9123456789"]);

const tracked = execFileSync("git", ["ls-files", "-z", "--", "*.md", ".env.example"], { cwd: new URL("../../..", import.meta.url).pathname }).toString().split("\0").filter(Boolean);

describe("no personal phone numbers in tracked prose", () => {
  it("scans the markdown files and .env.example", () => {
    expect(tracked.length).toBeGreaterThan(5);
    expect(tracked).toContain("docs/plan.md");
  });

  it("finds none that look real", () => {
    const hits: string[] = [];
    for (const file of tracked) {
      const text = readFileSync(new URL(`../../../${file}`, import.meta.url), "utf8");
      for (const m of text.matchAll(PHONE)) {
        const digits = m[0].replace(/\D/g, "").slice(-10);
        if (!PLACEHOLDERS.has(digits)) hits.push(`${file}: ${m[0].slice(0, 4)}…${digits.slice(-2)}`); // never print the whole number
      }
    }
    expect(hits).toEqual([]);
  });

  it("the pattern catches a number however it is written", () => {
    for (const s of [
      "call +91 9812345678 now", "9812345678", "+919812345678", "91-9812345678",
      "+91 98123 45678", "98123-45678", "+91-98123-45678", "(+91) 98123 45678", "9812 345 678", "tel: 98123 45678.",
    ]) expect(s.match(PHONE), s).not.toBeNull();
  });

  it("the pattern does not fire on dates, ids, versions or large numbers", () => {
    for (const s of [
      "id 1796013902174", "cid 6512482091477201989", "version 1.2345678901", "12345", "1,234,567,890",
      "2026-11-30", "2026-11-30 12:34:56", "sha 6f1b2b253e0a3c35a5d8fdba7153782d733f8b67",
    ]) expect(s.match(PHONE), s).toBeNull();
  });

  it("a longer grouped number is not cut short into a false match", () => {
    expect("98123 45678 90123".match(PHONE)).toBeNull();
  });
});
