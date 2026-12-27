import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as fc from "fast-check";

import { forEachLimited } from "./pool";

describe("work done a few items at a time", () => {
  it("does every item once within the limit, and after a failure starts nothing new and leaves nothing running", () =>
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 12 }), fc.integer({ min: 0, max: 5 }), fc.array(fc.nat(6), { maxLength: 12 }), async (succeeds, limit, delays) => {
        const items = succeeds.map((_, index) => index);
        const started: number[] = [];
        const failed: number[] = [];
        let running = 0;
        const settled = await forEachLimited(items, limit, async (item) => {
          assert.equal(failed.length, 0, `item ${item} started after a failure`);
          started.push(item);
          running += 1;
          assert.ok(running <= Math.max(1, limit), `${running} items at once`);
          for (let turn = 0; turn <= (delays[item] ?? 0); turn += 1) await Promise.resolve();
          running -= 1;
          if (succeeds[item]) return;
          failed.push(item);
          throw new Error(`item ${item}`);
        }).then(
          () => null,
          (error: Error) => error.message,
        );
        assert.equal(running, 0, "work was still running at the end");
        assert.deepEqual(started, items.slice(0, started.length));
        assert.equal(settled, failed.length ? `item ${failed[0]}` : null);
        if (!failed.length) assert.equal(started.length, items.length);
      }),
      { numRuns: 1000, examples: [[[false, false], 2, [6]]] },
    ));
});
