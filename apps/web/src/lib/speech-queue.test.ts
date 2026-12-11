import { describe, expect, it } from "vitest";
import { createSpeechQueue } from "./speech-queue";

function harness() {
  const waiting = new Set<() => void>();
  const queue = createSpeechQueue((run) => { waiting.add(run); return () => { waiting.delete(run); }; });
  const idle = () => { const batch = [...waiting]; waiting.clear(); for (const run of batch) run(); };
  return { queue, idle };
}

describe("lookup announcement ordering", () => {
  it("does not interrupt the first utterance when both steps arrive before speech is idle", () => {
    const { queue, idle } = harness();
    const heard: string[] = [];
    queue.add(() => { heard.push("shop found"); });
    queue.add(() => { heard.push("reviews found"); });
    idle();
    expect(heard).toEqual(["shop found"]);
    idle();
    expect(heard).toEqual(["shop found", "reviews found"]);
  });

  it("drops pending announcements from a lookup that was replaced", () => {
    const { queue, idle } = harness();
    const heard: string[] = [];
    queue.add(() => { heard.push("old shop"); });
    queue.clear();
    queue.add(() => { heard.push("new shop"); });
    idle();
    expect(heard).toEqual(["new shop"]);
  });
});
