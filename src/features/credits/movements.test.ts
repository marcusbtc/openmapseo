import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PAYG_ITEM, REVERSAL_ITEMS, REVERSAL_MOVEMENT, topUpItemName, topUpKind } from "./movements";

describe("names of the credit rows", () => {
  it("tells a monthly plan, a pay as you go and a pack apart", () => {
    assert.equal(topUpKind("omseo_sub_4000_monthly"), "monthlyPlan");
    assert.equal(topUpKind(PAYG_ITEM), "payAsYouGo");
    assert.equal(topUpKind("opengbp_credits_1250"), "creditPack");
    assert.equal(topUpKind("adjust"), "creditPack");
  });

  it("names a known top-up by its item and any other one as a credit pack", () => {
    assert.equal(topUpItemName("omseo_sub_1250_monthly"), "omseo_sub_1250_monthly");
    assert.equal(topUpItemName("opengbp_credits_350"), "opengbp_credits_350");
    assert.equal(topUpItemName(PAYG_ITEM), PAYG_ITEM);
    assert.equal(topUpItemName("unknown"), "creditPack");
  });

  it("keeps the stored names of a reversal", () => {
    assert.equal(REVERSAL_MOVEMENT, "reversal");
    assert.deepEqual([...REVERSAL_ITEMS], ["stripe_refund", "stripe_dispute", "stripe_dispute_won"]);
  });
});
