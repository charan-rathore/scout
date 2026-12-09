import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CASTING_RULES, CRAFT_RULES, renderCraftRules } from "@scout/creative";

const path = new URL("../../../.claude/skills/scout-storyboards/SKILL.md", import.meta.url);
const START = "<!-- craft-rules:start -->";
const END = "<!-- craft-rules:end -->";

describe("the project skill and the code follow the same rules", () => {
  const file = readFileSync(path, "utf8");
  const block = (text: string) => text.slice(text.indexOf(START) + START.length, text.indexOf(END)).trim();

  it("the rules block in SKILL.md equals what the prompts are built from", () => {
    if (process.env.UPDATE_SKILL) {
      writeFileSync(path, file.replace(/<!-- craft-rules:start -->[\s\S]*?<!-- craft-rules:end -->/, `${START}\n${renderCraftRules()}\n${END}`));
    }
    const now = readFileSync(path, "utf8");
    expect(block(now), "SKILL.md is stale: run UPDATE_SKILL=1 pnpm exec vitest run packages/creative/test/skill.test.ts").toBe(renderCraftRules());
  });

  it("has the frontmatter a project skill needs", () => {
    expect(file).toMatch(/^---\nname: scout-storyboards\ndescription: .{80,}\n---\n/);
  });

  it("states casting as Indian skin tones, not lighter skin", () => {
    expect(CASTING_RULES.join(" ")).toMatch(/Indian audience/);
    expect(CASTING_RULES.join(" ")).toMatch(/wheatish to deep brown/);
    expect(CRAFT_RULES.length).toBeGreaterThan(5);
  });
});
