import { describe, expect, it } from "vitest";
import { writeQueue } from "../src/lib/write-queue";

/** A write that stays in flight until the test says how it ends. */
function held(sent: string[], name: string) {
  let done!: () => void;
  let fail!: () => void;
  const reply = new Promise<string>((resolve, reject) => {
    done = () => resolve(name);
    fail = () => reject(new Error(name));
  });
  return { done, fail, send: () => (sent.push(name), reply) };
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("writeQueue", () => {
  it("holds a newer write until the one in flight has finished, and reports only the newer", async () => {
    const sent: string[] = [];
    const queue = writeQueue();
    const [first, second] = [held(sent, "first"), held(sent, "second")];
    const older = queue.latest(first.send);
    await settle();
    const newer = queue.latest(second.send);
    await settle();
    expect(sent).toEqual(["first"]);
    first.done();
    second.done();
    expect(await older).toBeUndefined();
    expect(await newer).toBe("second");
    expect(sent).toEqual(["first", "second"]);
  });

  it("skips a waiting write that a newer one replaces", async () => {
    const sent: string[] = [];
    const queue = writeQueue();
    const [first, second, third] = [held(sent, "first"), held(sent, "second"), held(sent, "third")];
    void queue.latest(first.send);
    await settle();
    void queue.latest(second.send);
    const last = queue.latest(third.send);
    first.done();
    third.done();
    expect(await last).toBe("third");
    expect(sent).toEqual(["first", "third"]);
  });

  it("forgets the failure of a replaced write, and keeps going", async () => {
    const sent: string[] = [];
    const queue = writeQueue();
    const [first, second] = [held(sent, "first"), held(sent, "second")];
    const older = queue.latest(first.send);
    await settle();
    const newer = queue.latest(second.send);
    first.fail();
    second.fail();
    await expect(older).resolves.toBeUndefined();
    await expect(newer).rejects.toThrow("second");
    await expect(queue.inTurn(async () => "removed")).resolves.toBe("removed");
  });
});
