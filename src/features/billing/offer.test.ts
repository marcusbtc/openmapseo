import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { MONTHLY_PLANS, PAY_AS_YOU_GO, chosenOffer, paygCreditPriceUsd, paygCredits, planById, readPaygAmount } from "./offer";
import { APPROVED_PACKS } from "@/features/gbp/prices";

import { checkoutTotalCents } from "./stripe/fee";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("offer config", () => {
  it("keeps the proposed monthly plans with their lookup keys", () => {
    assert.deepEqual(
      MONTHLY_PLANS.map((plan) => [plan.id, plan.usdCents, Number(plan.credits)]),
      [
        ["omseo_sub_1250_monthly", 2000, 1250],
        ["omseo_sub_4000_monthly", 5000, 4000],
        ["omseo_sub_10000_monthly", 10000, 10000],
      ],
    );
    assert.equal(planById("omseo_sub_4000_monthly")?.credits, 4000);
    assert.equal(planById(APPROVED_PACKS[1].id), null);
  });

  it("prices pay as you go at the rate of the smallest plan, rounded down", () => {
    assert.equal(paygCreditPriceUsd(), 0.016);
    assert.equal(paygCredits(10), 625);
    assert.equal(paygCredits(15), 937);
    assert.equal(paygCredits(20), 1250);
    assert.equal(paygCredits(1000), 62500);
    assert.equal(checkoutTotalCents(PAY_AS_YOU_GO.minUsd * 100, 8), 1080);
  });

  it("accepts only whole dollars from the minimum to the maximum", () => {
    assert.equal(readPaygAmount("10"), 10);
    assert.equal(readPaygAmount(10), 10);
    assert.equal(readPaygAmount(" 250 "), 250);
    assert.equal(readPaygAmount("1000"), 1000);
    for (const bad of ["9", 9, "1001", "10.5", 10.5, "", "-10", "1e2", null, undefined, "ten"]) assert.equal(readPaygAmount(bad), null, String(bad));
  });

  it("reads the choice from the sign-up link", () => {
    assert.deepEqual(chosenOffer("payg"), { kind: "payg" });
    assert.equal(chosenOffer("omseo_sub_1250_monthly")?.kind, "plan");
    assert.equal(chosenOffer("nope"), null);
    assert.equal(chosenOffer(null), null);
  });

  it("is the one place the screens read prices from", () => {
    for (const file of ["./offer-choice.tsx", "./payg-field.tsx", "../site/offer-cards.tsx"]) {
      const source = read(file);
      assert.doesNotMatch(source, /US\$ ?\d|\b(2000|5000|10000|1250|4000|625)\b/, file);
    }
  });
});
