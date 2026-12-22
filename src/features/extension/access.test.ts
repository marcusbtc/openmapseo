import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { extensionOpen } from "./access";

const billing = process.env.BILLING;

describe("who can install the extension", () => {
  afterEach(() => {
    if (billing === undefined) delete process.env.BILLING;
    else process.env.BILLING = billing;
  });

  it("asks for a purchase while credits are sold", () => {
    delete process.env.BILLING;
    assert.equal(extensionOpen({ admin: false, paid: false }), false);
    assert.equal(extensionOpen({ admin: false, paid: true }), true);
    assert.equal(extensionOpen({ admin: true, paid: false }), true);
  });

  it("never asks for a purchase on a server that sells nothing", () => {
    process.env.BILLING = "off";
    assert.equal(extensionOpen({ admin: false, paid: false }), true);
  });
});
