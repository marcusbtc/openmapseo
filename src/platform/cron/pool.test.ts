import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { forEachLimited } from "./pool";

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

describe("forEachLimited", () => {
  it("visits every item once and never runs more than the limit at a time", async () => {
    const items = Array.from({ length: 23 }, (_, i) => i);
    const seen: number[] = [];
    let running = 0;
    let peak = 0;
    await forEachLimited(items, 4, async (item) => {
      running += 1;
      peak = Math.max(peak, running);
      await tick();
      seen.push(item);
      running -= 1;
    });
    assert.deepEqual([...seen].sort((a, b) => a - b), items);
    assert.equal(peak, 4);
  });

  it("starts items in order and runs one at a time with a limit of 1", async () => {
    const started: number[] = [];
    let running = 0;
    let peak = 0;
    await forEachLimited([1, 2, 3], 1, async (item) => {
      started.push(item);
      running += 1;
      peak = Math.max(peak, running);
      await tick();
      running -= 1;
    });
    assert.deepEqual(started, [1, 2, 3]);
    assert.equal(peak, 1);
  });

  it("treats a limit below 1 as 1 and finishes on an empty list", async () => {
    let calls = 0;
    await forEachLimited([], 5, async () => {
      calls += 1;
    });
    await forEachLimited(["a"], 0, async () => {
      calls += 1;
    });
    assert.equal(calls, 1);
  });

  it("rejects when a step throws", async () => {
    await assert.rejects(
      forEachLimited([1, 2], 2, async (item) => {
        if (item === 2) throw new Error("boom");
      }),
      /boom/,
    );
  });

  it("after a failure starts no new items and waits for the ones in flight before rejecting", async () => {
    const started: number[] = [];
    const finished: number[] = [];
    const run = forEachLimited([1, 2, 3, 4, 5], 2, async (item) => {
      started.push(item);
      if (item === 1) throw new Error("first");
      await tick();
      await tick();
      finished.push(item);
    });
    await assert.rejects(run, /first/);
    assert.deepEqual(started, [1, 2]);
    assert.deepEqual(finished, [2]);
  });

  it("rejects with the first error when several steps fail", async () => {
    await assert.rejects(
      forEachLimited([1, 2], 2, async (item) => {
        if (item === 2) throw new Error("second");
        await tick();
        throw new Error("late");
      }),
      /second/,
    );
  });
});
