import { describe, expect, it } from "vitest";
import { newWords } from "./ListeningScene";

describe("newWords", () => {
  it("flies only the words added since the last transcript", () => {
    expect(newWords("", "is hafte")).toEqual(["is", "hafte"]);
    expect(newWords("is hafte", "is hafte paneer bechna")).toEqual(["paneer", "bechna"]);
  });
  it("re-flies a word the recogniser corrected", () => {
    expect(newWords("is hafte pa", "is hafte paneer")).toEqual(["paneer"]);
  });
  it("sends nothing when nothing changed", () => {
    expect(newWords("namaste", "namaste")).toEqual([]);
  });
});
