import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { APPROVED_PACKS } from "@/features/gbp/prices";

import { packPrice, pricePerCredit } from "./fee-text";
import { checkoutTotalCents, feeCents } from "./stripe/fee";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("pack price text", () => {
  it("shows the pack price, the fee and the total the checkout charges", () => {
    const first = packPrice(APPROVED_PACKS[0], "en", 8);
    assert.equal(first.price, "US$\u00a07");
    assert.equal(first.fee, "US$\u00a00.56");
    assert.equal(first.total, "US$\u00a07.56");
    for (const pack of APPROVED_PACKS) {
      const shown = packPrice(pack, "en", 8);
      assert.equal(shown.totalCents, checkoutTotalCents(pack.usdCents, 8));
      assert.equal(shown.totalCents, pack.usdCents + feeCents(pack.usdCents, 8));
    }
    assert.equal(packPrice(APPROVED_PACKS[0], "pt-BR", 8).total, "US$\u00a07,56");
    assert.equal(packPrice(APPROVED_PACKS[0], "en", 0).total, "US$\u00a07");
  });

  it("the checkout charges the same total with the same fee setting", () => {
    const checkout = read("./stripe/offer-checkout.ts");
    assert.match(checkout, /const percent = feePercent\(\);/);
    assert.match(checkout, /const fee = feeCents\(priceCents, percent\);/);
    assert.match(checkout, /totalCents: checkoutTotalCents\(priceCents, percent\)/);
    assert.match(read("./fee-text.ts"), /percent: number = feePercent\(\)/);
  });

  it("gives the price per credit from the pack data, lower for bigger packs", () => {
    assert.deepEqual(
      APPROVED_PACKS.map((pack) => pricePerCredit(pack, "en")),
      ["US$\u00a00.02", "US$\u00a00.016", "US$\u00a00.0125", "US$\u00a00.01"],
    );
  });
});
