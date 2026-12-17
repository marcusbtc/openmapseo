import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { APPROVED_PACKS } from "@/features/gbp/prices";

import { checkoutSessionRequest } from "./checkout";
import { feeCents, feePercent } from "./fee";

describe("checkout processing fee", () => {
  it("reads a whole percent up to 30 and falls back to none", () => {
    assert.equal(feePercent("8"), 8);
    assert.equal(feePercent(" 30 "), 30);
    assert.equal(feePercent(""), 0);
    assert.equal(feePercent(undefined), 0);
    assert.equal(feePercent("31"), 0);
    assert.equal(feePercent("8.5"), 0);
    assert.equal(feePercent("-8"), 0);
  });

  it("rounds the fee to the cent", () => {
    assert.equal(feeCents(700, 8), 56);
    assert.equal(feeCents(2000, 8), 160);
    assert.equal(feeCents(700, 0), 0);
  });

  it("adds the fee as a second line and keeps the pack first", () => {
    const base = { pacote: APPROVED_PACKS[0], priceId: "price_1", accountId: "acc", successUrl: "https://x/s", cancelUrl: "https://x/c", sufixo: "abcdefgh" };
    assert.deepEqual(checkoutSessionRequest({ ...base, fee: { cents: 56, name: "Processing fee (8%)" } }).line_items, [
      { price: "price_1", quantity: 1 },
      { price_data: { currency: "usd", unit_amount: 56, product_data: { name: "Processing fee (8%)" } }, quantity: 1 },
    ]);
    assert.deepEqual(checkoutSessionRequest({ ...base, fee: { cents: 0, name: "x" } }).line_items, [{ price: "price_1", quantity: 1 }]);
    assert.deepEqual(checkoutSessionRequest(base).line_items, [{ price: "price_1", quantity: 1 }]);
  });
});
