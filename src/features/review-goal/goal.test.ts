import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { compareWithCompetitors, readGoalInput, reviewGoal } from "./goal";

describe("review goal", () => {
  it("counts the five-star reviews that lift the average to the target", () => {
    assert.deepEqual(reviewGoal({ rating: 4.2, count: 37, target: 4.6 }), { needed: 37, reachable: true, average: 4.6 });
    assert.deepEqual(reviewGoal({ rating: 4, count: 10, target: 4.5 }), { needed: 10, reachable: true, average: 4.5 });
  });

  it("rounds up, so the average after the reviews is never below the target", () => {
    const goal = reviewGoal({ rating: 4.3, count: 128, target: 4.7 });
    assert.equal(goal.needed, 171);
    assert.ok((4.3 * 128 + 5 * 171) / (128 + 171) >= 4.7);
    assert.ok((4.3 * 128 + 5 * 170) / (128 + 170) < 4.7);
  });

  it("needs nothing when the rating already reaches the target", () => {
    assert.deepEqual(reviewGoal({ rating: 4.8, count: 50, target: 4.5 }), { needed: 0, reachable: true, average: 4.8 });
  });

  it("asks for one review when the profile has none", () => {
    assert.deepEqual(reviewGoal({ rating: 0, count: 0, target: 4.5 }), { needed: 1, reachable: true, average: 5 });
  });

  it("says a 5.0 target is out of reach once any review is below five stars", () => {
    assert.deepEqual(reviewGoal({ rating: 4.9, count: 20, target: 5 }), { needed: null, reachable: false, average: 4.9 });
    assert.deepEqual(reviewGoal({ rating: 5, count: 20, target: 5 }), { needed: 0, reachable: true, average: 5 });
  });

  it("reads the form input and refuses values outside the scale", () => {
    assert.deepEqual(readGoalInput({ rating: "4,2", count: "37", target: "4.6" }), { ok: true, input: { rating: 4.2, count: 37, target: 4.6 } });
    assert.deepEqual(readGoalInput({ rating: "6", count: "37", target: "4.6" }), { ok: false, error: "rating" });
    assert.deepEqual(readGoalInput({ rating: "4", count: "-1", target: "4.6" }), { ok: false, error: "count" });
    assert.deepEqual(readGoalInput({ rating: "4", count: "2.5", target: "4.6" }), { ok: false, error: "count" });
    assert.deepEqual(readGoalInput({ rating: "4", count: "10", target: "0.5" }), { ok: false, error: "target" });
    assert.deepEqual(readGoalInput({ rating: "", count: "0", target: "4.5" }), { ok: true, input: { rating: 0, count: 0, target: 4.5 } });
    assert.deepEqual(readGoalInput({ rating: "0", count: "12", target: "4.5" }), { ok: false, error: "rating" });
  });

  it("compares with competitors: five-star reviews to match each rating and reviews to pass each count", () => {
    const rows = compareWithCompetitors({ rating: 4.2, count: 37 }, [
      { name: "Bakery A", rating: 4.6, reviewCount: 210 },
      { name: "Bakery B", rating: 4.1, reviewCount: 30 },
      { name: "Bakery C", rating: null, reviewCount: null },
      { name: "Bakery D", rating: 4.9, reviewCount: 80 },
    ]);
    assert.deepEqual(rows, [
      { name: "Bakery A", rating: 4.6, reviewCount: 210, toMatchRating: 37, toPassCount: 174 },
      { name: "Bakery B", rating: 4.1, reviewCount: 30, toMatchRating: 0, toPassCount: 0 },
      { name: "Bakery D", rating: 4.9, reviewCount: 80, toMatchRating: 259, toPassCount: 44 },
    ]);
  });
});
