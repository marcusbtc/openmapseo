import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { listPrice, PRICE_ITEMS, regularPrice } from "@/features/gbp/prices";

import { activeDiscount } from "./discount";
import { discountNoteText, regularPriceTemplate } from "./discount-note";

describe("credit prices in an install of its own", () => {
  it("have no discount to apply or to announce", async () => {
    assert.equal(activeDiscount(new Date()), null);
    assert.equal(await discountNoteText(), null);
    assert.equal(await regularPriceTemplate(), "");
    for (const item of PRICE_ITEMS) assert.equal(listPrice(item, 7), regularPrice(item, 7), item);
  });
});
