import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

/**
 * This repository is public. Prose files (plan, docs, README, env examples) must not carry a real person's phone number: the owner's number
 * was once committed to plan.md to explain who a call is *to*, which needs no number at all (AGENTS.md: never commit private data).
 * Placeholders that are obviously not real are allowed.
 */
const PHONE = /(?<![\d.])(?:\+?91[\s-]?)?[6-9]\d{9}(?![\d.])/g;
const PLACEHOLDERS = new Set(["9876543210", "9999999999", "9000000000", "9123456789"]);

const tracked = execFileSync("git", ["ls-files", "-z", "--", "*.md", ".env.example"], { cwd: new URL("../../..", import.meta.url).pathname }).toString().split("\0").filter(Boolean);

describe("no personal phone numbers in tracked prose", () => {
  it("scans the markdown files and .env.example", () => {
    expect(tracked.length).toBeGreaterThan(5);
    expect(tracked).toContain("plan.md");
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

  it("the pattern does catch a number written with a country code or spaces", () => {
    for (const s of ["call +91 9812345678 now", "9812345678", "+919812345678", "91-9812345678"]) expect(s.match(PHONE)).not.toBeNull();
    for (const s of ["id 1796013902174", "cid 6512482091477201989", "version 1.2345678901", "12345"]) expect(s.match(PHONE)).toBeNull();
  });
});
