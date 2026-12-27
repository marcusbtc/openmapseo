import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { shareCredits, sharesOf } from "./share";

describe("sharing a charge between the parts of a read", () => {
  it("gives every part the same whole number when the charge divides evenly", () => {
    assert.deepEqual(shareCredits(9, 3), [3, 3, 3]);
  });

  it("never loses or invents a credit when it does not", () => {
    assert.deepEqual(shareCredits(5, 3), [2, 2, 1]);
    assert.deepEqual(shareCredits(1, 2), [1, 0]);
    assert.equal(shareCredits(13, 7).reduce((sum, share) => sum + share, 0), 13);
    assert.deepEqual(shareCredits(0, 2), [0, 0]);
    assert.deepEqual(shareCredits(4, 0), []);
  });

  it("adds up the shares of the picked parts", () => {
    assert.equal(sharesOf([2, 2, 1], (index) => index !== 0), 3);
    assert.equal(sharesOf([2, 2, 1], () => true), 5);
  });
});
