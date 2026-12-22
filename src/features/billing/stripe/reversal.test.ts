import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { handleReversal, planReversal, reversalShare, type ReversalDeps, type ReversalInput } from "./reversal";
import { chargeObject, disputeObject } from "./stripe-fixtures";

function stubDeps(over: Partial<ReversalDeps> = {}) {
  const calls: ReversalInput[] = [];
  const deps: ReversalDeps = {
    store: {
      findPurchase: async (ids) => (ids.includes("cs_test_1") ? { purchaseId: "cs_test_1", accountId: "acc", credits: 625 } : null),
      findDispute: async () => null,
      async reverse(input) {
        calls.push(input);
        return { applied: true, balance: 0, credits: input.share };
      },
    },
    charge: async (id) => ({ id, amount: 1080, amountRefunded: 0, paymentIntentId: "pi_1" }),
    purchaseIds: async (pi) => (pi === "pi_1" ? ["cs_test_1"] : []),
    ...over,
  };
  return { deps, calls };
}

describe("refund and dispute share of a purchase", () => {
  it("takes the whole purchase on a full refund and a floored share on a partial one", () => {
    assert.equal(reversalShare(625, 1080, 1080), 625);
    assert.equal(reversalShare(625, 540, 1080), 312);
    assert.equal(reversalShare(625, 0, 1080), 0);
    assert.equal(reversalShare(625, 2000, 1080), 625);
    assert.equal(reversalShare(625, 100, 0), 625);
  });

  it("claims only what earlier events did not, and never takes more than the balance", () => {
    assert.deepEqual(planReversal({ kind: "refund", share: 312, claimedBefore: 0, balance: 500, disputeTaken: null }), { claimed: 312, credits: 312 });
    assert.deepEqual(planReversal({ kind: "refund", share: 625, claimedBefore: 312, balance: 100, disputeTaken: null }), { claimed: 313, credits: 100 });
    assert.deepEqual(planReversal({ kind: "dispute", share: 625, claimedBefore: 625, balance: 900, disputeTaken: null }), { claimed: 0, credits: 0 });
    assert.deepEqual(planReversal({ kind: "refund", share: 625, claimedBefore: 0, balance: -5, disputeTaken: null }), { claimed: 625, credits: 0 });
  });

  it("gives back what a won dispute took and moves nothing on a lost one", () => {
    assert.deepEqual(planReversal({ kind: "dispute_won", share: 0, claimedBefore: 625, balance: 0, disputeTaken: { claimed: 625, credits: 400 } }), { claimed: -625, credits: -400 });
    assert.deepEqual(planReversal({ kind: "dispute_won", share: 0, claimedBefore: 0, balance: 0, disputeTaken: null }), { claimed: 0, credits: 0 });
    assert.deepEqual(planReversal({ kind: "dispute_lost", share: 0, claimedBefore: 625, balance: 50, disputeTaken: { claimed: 625, credits: 400 } }), { claimed: 0, credits: 0 });
  });
});

describe("reading refund and dispute events", () => {
  it("finds the purchase of a refunded charge through its payment and passes the refunded share", async () => {
    const run = stubDeps();
    const result = await handleReversal(run.deps, "charge.refunded", "evt_r", chargeObject({ id: "ch_1", paymentIntent: "pi_1", amount: 1080, refunded: 540 }));
    assert.equal(result.tipo, "reversed");
    assert.deepEqual(run.calls[0], { eventId: "evt_r", kind: "refund", purchase: { purchaseId: "cs_test_1", accountId: "acc", credits: 625 }, chargeId: "ch_1", disputeId: null, disputeStatus: null, share: 312 });
  });

  it("ignores a charge that no credited purchase paid for", async () => {
    const run = stubDeps();
    const quiet = console.warn;
    console.warn = () => {};
    try {
      assert.deepEqual(await handleReversal(run.deps, "charge.refunded", "evt_x", chargeObject({ id: "ch_9", paymentIntent: "pi_other", amount: 1080, refunded: 1080 })), { tipo: "ignorado" });
    } finally {
      console.warn = quiet;
    }
    assert.equal(run.calls.length, 0);
  });

  it("waits when the payment has a checkout that is not credited yet", async () => {
    const run = stubDeps();
    run.deps.store.findPurchase = async () => null;
    const quiet = console.warn;
    console.warn = () => {};
    try {
      assert.deepEqual(await handleReversal(run.deps, "charge.refunded", "evt_p", chargeObject({ id: "ch_1", paymentIntent: "pi_1", amount: 1080, refunded: 1080 })), { tipo: "pending" });
      assert.deepEqual(await handleReversal(run.deps, "charge.dispute.created", "evt_q", disputeObject({ id: "dp_9", charge: "ch_1", paymentIntent: "pi_1", amount: 1080, status: "needs_response" })), { tipo: "pending" });
    } finally {
      console.warn = quiet;
    }
    assert.equal(run.calls.length, 0);
  });

  it("reads the disputed charge to size the share and records the dispute status", async () => {
    const run = stubDeps({ charge: async (id) => ({ id, amount: 1080, amountRefunded: 540, paymentIntentId: "pi_1" }) });
    await handleReversal(run.deps, "charge.dispute.created", "evt_d", disputeObject({ id: "dp_1", charge: "ch_1", paymentIntent: "pi_1", amount: 540, status: "needs_response" }));
    assert.equal(run.calls[0]?.kind, "dispute");
    assert.equal(run.calls[0]?.share, 625);
    assert.equal(run.calls[0]?.disputeId, "dp_1");
    assert.equal(run.calls[0]?.disputeStatus, "needs_response");
  });

  it("closes a known dispute as won or lost, and opens a lost one it never saw", async () => {
    const known = stubDeps();
    known.deps.store.findDispute = async () => ({ accountId: "acc", purchaseId: "cs_test_1", chargeId: "ch_1", status: "needs_response" });
    await handleReversal(known.deps, "charge.dispute.closed", "evt_w", disputeObject({ id: "dp_1", charge: "ch_1", paymentIntent: "pi_1", amount: 1080, status: "won" }));
    await handleReversal(known.deps, "charge.dispute.closed", "evt_l", disputeObject({ id: "dp_1", charge: "ch_1", paymentIntent: "pi_1", amount: 1080, status: "lost" }));
    assert.deepEqual(known.calls.map((call) => [call.kind, call.disputeStatus]), [["dispute_won", "won"], ["dispute_lost", "lost"]]);
    const unseen = stubDeps();
    assert.deepEqual(await handleReversal(unseen.deps, "charge.dispute.closed", "evt_u", disputeObject({ id: "dp_2", charge: "ch_1", paymentIntent: "pi_1", amount: 1080, status: "won" })), { tipo: "pending" });
    await handleReversal(unseen.deps, "charge.dispute.closed", "evt_v", disputeObject({ id: "dp_3", charge: "ch_1", paymentIntent: "pi_1", amount: 1080, status: "lost" }));
    assert.deepEqual(unseen.calls.map((call) => [call.kind, call.disputeStatus, call.share]), [["dispute", "lost", 625]]);
  });
});
