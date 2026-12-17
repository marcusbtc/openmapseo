import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PENDING_WINDOW_MS, purchaseView, readSessionId } from "./purchase";

const SESSION = "cs_test_a0iq6eqfWAoFb6vwNTXr2Hsc6Ai6";
const base = { sessionId: SESSION, accountId: "acc-1", balance: 350, startedAt: 1_000, now: 2_000 };

describe("purchase success page", () => {
  it("accepts only a Stripe checkout session id", () => {
    assert.equal(readSessionId(SESSION), SESSION);
    assert.equal(readSessionId([SESSION, "x"]), SESSION);
    assert.equal(readSessionId("{CHECKOUT_SESSION_ID}"), null);
    assert.equal(readSessionId("cs_test_<script>"), null);
    assert.equal(readSessionId(undefined), null);
  });

  it("shows the credits once the webhook credited this account", () => {
    assert.deepEqual(purchaseView({ ...base, credited: { accountId: "acc-1", credits: 350 } }), { state: "done", credits: 350, balance: 350 });
  });

  it("never shows another account's purchase", () => {
    assert.deepEqual(purchaseView({ ...base, credited: { accountId: "acc-2", credits: 350 } }), { state: "unknown", balance: 350 });
  });

  it("waits for the webhook right after checkout, then stops waiting", () => {
    assert.deepEqual(purchaseView({ ...base, credited: null }), { state: "pending", balance: 350 });
    assert.deepEqual(purchaseView({ ...base, credited: null, now: 1_000 + PENDING_WINDOW_MS }), { state: "unknown", balance: 350 });
    assert.deepEqual(purchaseView({ ...base, credited: null, startedAt: null }), { state: "unknown", balance: 350 });
  });

  it("has nothing to show without a session id", () => {
    assert.deepEqual(purchaseView({ ...base, sessionId: null, credited: null }), { state: "missing" });
  });
});
