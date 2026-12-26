import { describe, expect, it } from "vitest";
import { vaultFolders } from "../src/app/ResearchSheets";

describe("the downloaded vault, as the export sheet lists it", () => {
  it("counts each folder and names the loose files", () => {
    expect(vaultFolders([
      { path: "Scout-Vault/Evidence/a.md" }, { path: "Scout-Vault/Evidence/b.md" },
      { path: "Scout-Vault/Briefs/brief.md" }, { path: "Scout-Vault/Research Map.canvas" },
    ])).toEqual(["Evidence/ (2 notes)", "Briefs/ (1 note)", "Research Map.canvas"]);
  });
});
