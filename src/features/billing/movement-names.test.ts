import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PAYG_ITEM as NAMED_PAYG, REVERSAL_ITEMS as NAMED_REVERSALS, REVERSAL_MOVEMENT as NAMED_REVERSAL, topUpItemName, topUpKind } from "@/features/credits/movements";
import { APPROVED_PACKS } from "@/features/gbp/prices";
import { MONTHLY_PLANS, PAYG_ITEM } from "./offer";
import { REVERSAL_ITEMS, REVERSAL_MOVEMENT } from "./stripe/reversal";

describe("the credit history knows everything that is on sale", () => {
  it("names every plan, pack and reversal that a payment writes", () => {
    for (const { id } of MONTHLY_PLANS) assert.deepEqual([topUpKind(id), topUpItemName(id)], ["monthlyPlan", id]);
    for (const { id } of APPROVED_PACKS) assert.deepEqual([topUpKind(id), topUpItemName(id)], ["creditPack", id]);
    assert.equal(NAMED_PAYG, PAYG_ITEM);
    assert.equal(NAMED_REVERSAL, REVERSAL_MOVEMENT);
    assert.deepEqual([...NAMED_REVERSALS].sort(), Object.values(REVERSAL_ITEMS).sort());
  });
});
