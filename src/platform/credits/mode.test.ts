import assert from "node:assert/strict";
import { describe, it } from "node:test";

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
});
