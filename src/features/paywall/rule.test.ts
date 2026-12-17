import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PAYMENT_REQUIRED, PAYWALL_OPEN_ACTIONS, accountOpen, actionOpenWhileLocked } from "./rule";

describe("paywall rule", () => {
  it("never locks an account when billing is off", () => {
    assert.equal(accountOpen({ billing: false, paid: false, granted: false, admin: false }), true);
  });

  it("locks an account with billing on until it buys, is granted credits or belongs to an install admin", () => {
    assert.equal(accountOpen({ billing: true, paid: false, granted: false, admin: false }), false);
    assert.equal(accountOpen({ billing: true, paid: true, granted: false, admin: false }), true);
    assert.equal(accountOpen({ billing: true, paid: false, granted: true, admin: false }), true);
    assert.equal(accountOpen({ billing: true, paid: false, granted: false, admin: true }), true);
  });

  it("keeps only the five actions that let an agent buy open on the account API", () => {
    assert.deepEqual([...PAYWALL_OPEN_ACTIONS].sort(), ["create_checkout", "get_account", "get_checkout", "get_credits", "list_credit_packs"]);
    assert.equal(actionOpenWhileLocked("get_checkout"), true);
    assert.equal(actionOpenWhileLocked("create_checkout"), true);
    assert.equal(actionOpenWhileLocked("get_account"), true);
    assert.equal(actionOpenWhileLocked("list_profiles"), false);
    assert.deepEqual([PAYMENT_REQUIRED.status, PAYMENT_REQUIRED.code], [402, "payment_required"]);
  });
});
