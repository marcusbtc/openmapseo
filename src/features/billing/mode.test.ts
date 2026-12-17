import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { quote } from "@/features/gbp/prices";

import { isBillingOn } from "./mode";

function withBilling(value: string | undefined, body: () => void) {
  const before = process.env.BILLING;
  if (value === undefined) delete process.env.BILLING;
  else process.env.BILLING = value;
  try {
    body();
  } finally {
    if (before === undefined) delete process.env.BILLING;
    else process.env.BILLING = before;
  }
}

describe("billing mode", () => {
  it("is on unless BILLING is off", () => {
    withBilling(undefined, () => assert.equal(isBillingOn(), true));
    withBilling("", () => assert.equal(isBillingOn(), true));
    withBilling("on", () => assert.equal(isBillingOn(), true));
    withBilling(" OFF ", () => assert.equal(isBillingOn(), false));
  });

  it("quotes every paid read at zero credits when billing is off", () => {
    withBilling(undefined, () => assert.ok(quote("gradePonto", 49) > 0));
    withBilling("off", () => {
      assert.equal(quote("gradePonto", 49), 0);
      assert.equal(quote("saude"), 0);
    });
  });

  it("still rejects a bad quantity when billing is off", () => {
    withBilling("off", () => assert.throws(() => quote("saude", 0), TypeError));
  });
});
