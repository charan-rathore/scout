import { describe, expect, it } from "vitest";
import { cueFor } from "../src/lib/feel";

const run = { completed: ["done", "print"], failed: "land" } as const;

describe("sound cues follow real transitions only", () => {
  it("stays quiet on the first value, so reopening finished work is silent", () => {
    expect(cueFor(null, "completed", run, "run-1")).toEqual([]);
  });

  it("plays when the same run finishes", () => {
    expect(cueFor({ v: "running", scope: "run-1" }, "completed", run, "run-1")).toEqual(["done", "print"]);
    expect(cueFor({ v: "running", scope: "run-1" }, "failed", run, "run-1")).toEqual(["land"]);
  });

  it("stays quiet when switching to another run or investigation", () => {
    expect(cueFor({ v: "running", scope: "run-1" }, "completed", run, "run-2")).toEqual([]);
  });

  it("stays quiet when nothing changed or the value has no cue", () => {
    expect(cueFor({ v: "completed", scope: "run-1" }, "completed", run, "run-1")).toEqual([]);
    expect(cueFor({ v: "queued", scope: "run-1" }, "running", run, "run-1")).toEqual([]);
    expect(cueFor({ v: "running", scope: "run-1" }, undefined, run, "run-1")).toEqual([]);
  });
});
