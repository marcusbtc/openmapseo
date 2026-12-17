import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { discounted } from "@/features/billing/discount";
import { MONTHLY_PLANS } from "@/features/billing/offer";
import { regularPrice } from "@/features/gbp/prices";

import { CLAIM_GRID_SIDE, gridsPerMonth, healthPrice, sampleGridPrice } from "./price-claims";

const LAUNCH = { percent: 50, until: "2027-01-31" };

describe("price claims on the public site", () => {
  it("counts the grids a plan pays for at the regular price, which a monthly plan keeps after the launch price ends", () => {
    const grid = regularPrice("gradePonto", CLAIM_GRID_SIDE * CLAIM_GRID_SIDE);
    assert.equal(grid, 17);
    for (const plan of MONTHLY_PLANS) {
      assert.equal(gridsPerMonth(plan.credits, null).regular, Math.floor(plan.credits / grid));
      assert.equal(gridsPerMonth(plan.credits, null).launch, null);
      assert.equal(gridsPerMonth(plan.credits, LAUNCH).regular, Math.floor(plan.credits / grid));
    }
    assert.deepEqual(
      MONTHLY_PLANS.map((plan) => gridsPerMonth(plan.credits, null).regular),
      [73, 235, 588],
    );
  });

  it("adds the launch count only while the launch price is on", () => {
    assert.deepEqual(
      MONTHLY_PLANS.map((plan) => gridsPerMonth(plan.credits, LAUNCH).launch),
      MONTHLY_PLANS.map((plan) => Math.floor(plan.credits / discounted(17, LAUNCH))),
    );
    assert.deepEqual(
      MONTHLY_PLANS.map((plan) => gridsPerMonth(plan.credits, LAUNCH).launch),
      [138, 444, 1111],
    );
  });

  it("states the health reading and the sample grid at the regular price, with the launch price beside it", () => {
    assert.deepEqual(healthPrice(null), { regular: regularPrice("saude"), launch: null });
    assert.deepEqual(healthPrice(LAUNCH), { regular: 3, launch: 2 });
    assert.deepEqual(sampleGridPrice(null), { regular: 17, launch: null });
    assert.deepEqual(sampleGridPrice(LAUNCH), { regular: 17, launch: 9 });
  });
});
