import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, describe, it } from "node:test";

import Stripe from "stripe";

import { prepareDatabase, setTestEnvironment, stubNextRequest } from "@/platform/auth/test-support";

import { chargeObject, disputeObject, paygSessionObject, stripeEvent } from "./stripe-fixtures";

stubNextRequest();
setTestEnvironment();
const { directory, root } = prepareDatabase("stripe-reversal-");
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { spendCredits } = await import("@/features/gbp/record");
const { receiveWebhook } = await import("./credit");
const { handleStripeEvent } = await import("./offer-events");
const { prismaCreditStore } = await import("./store");
const { prismaSubscriptionStore } = await import("./subscription-store");
const { paymentsHeld, prismaReversalStore } = await import("./reversal-store");

after(() => {
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const SECRET = "whsec_test_reversal";
const CHARGE_CENTS = 1080;

type Purchase = { accountId: string; sessionId: string; paymentIntent: string; chargeId: string };

const charges = new Map<string, { amount: number; amountRefunded: number; paymentIntentId: string }>();
const sessionsByPayment = new Map<string, string>();

async function deliver(event: object): Promise<{ status: number; corpo: Record<string, unknown> }> {
  const payload = JSON.stringify(event);
  return receiveWebhook({
    live: false,
    corpo: payload,
    assinatura: Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }),
    segredo: SECRET,
    verificar: (body, header, secret) => Stripe.webhooks.constructEvent(body, header, secret),
    creditar: (parsed) =>
      handleStripeEvent(
        {
          store: prismaCreditStore(db),
          subscriptions: prismaSubscriptionStore(db),
          session: async () => ({}),
          invoice: async () => null,
          subscription: async () => null,
          cancelPlan: async () => assert.fail("no plan may be canceled"),
          percent: 8,
          reversals: {
            store: prismaReversalStore(db),
            charge: async (id) => {
              const found = charges.get(id);
              return found ? { id, ...found } : null;
            },
            purchaseIds: async (paymentIntentId) => {
              const sessionId = sessionsByPayment.get(paymentIntentId);
              return sessionId ? [sessionId] : [];
            },
          },
        },
        parsed,
      ),
  });
}

async function balance(accountId: string): Promise<number> {
  return (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
}

async function openCheckout(name: string): Promise<Purchase> {
  const account = await db.account.create({ data: { name } });
  const purchase = { accountId: account.id, sessionId: `cs_test_${name}`, paymentIntent: `pi_${name}`, chargeId: `ch_${name}` };
  sessionsByPayment.set(purchase.paymentIntent, purchase.sessionId);
  charges.set(purchase.chargeId, { amount: CHARGE_CENTS, amountRefunded: 0, paymentIntentId: purchase.paymentIntent });
  return purchase;
}

async function pay(name: string, purchase: Purchase) {
  return deliver(stripeEvent(`evt_paid_${name}`, "checkout.session.completed", paygSessionObject({ id: purchase.sessionId, accountId: purchase.accountId, paymentIntent: purchase.paymentIntent })));
}

async function buy(name: string): Promise<Purchase> {
  const purchase = await openCheckout(name);
  assert.deepEqual((await pay(name, purchase)).corpo, { creditado: true, saldo: 625 });
  return purchase;
}

async function grant(accountId: string, credits: number, reference: string): Promise<void> {
  const after = (await balance(accountId)) + credits;
  await db.creditBalance.update({ where: { accountId }, data: { balance: after } });
  await db.creditMovement.create({ data: { accountId, type: "ajuste", credits, item: "ajuste:test", reference, balanceAfter: after } });
}

function refunded(purchase: Purchase, eventId: string, cents: number) {
  return stripeEvent(eventId, "charge.refunded", chargeObject({ id: purchase.chargeId, paymentIntent: purchase.paymentIntent, amount: CHARGE_CENTS, refunded: cents }));
}

function dispute(purchase: Purchase, eventId: string, type: string, status: string) {
  return stripeEvent(eventId, type, disputeObject({ id: `dp_${purchase.chargeId}`, charge: purchase.chargeId, paymentIntent: purchase.paymentIntent, amount: CHARGE_CENTS, status }));
}

async function reversals(accountId: string) {
  return db.creditMovement.findMany({ where: { accountId, type: "reversal" }, orderBy: { createdAt: "asc" }, select: { credits: true, item: true, reference: true, balanceAfter: true } });
}

async function spendOne(accountId: string, reference: string) {
  return spendCredits(accountId, "saude", 1, reference, { source: "real" });
}

describe("Stripe refunds take back the unused credits of the purchase", () => {
  it("a partial refund takes its share once per event, and a later full refund takes the rest down to zero", async () => {
    const purchase = await buy("refund");
    const spent = await spendOne(purchase.accountId, "spend:refund:1");
    assert.ok(spent.ok);
    const left = 625 - spent.charged;

    const partial = await deliver(refunded(purchase, "evt_refund_half", 540));
    assert.deepEqual(partial, { status: 200, corpo: { creditado: false, saldo: left - 312, motivo: "reversed" } });
    assert.deepEqual((await deliver(refunded(purchase, "evt_refund_half", 540))).corpo, { creditado: false, saldo: left - 312, motivo: "already_reversed" });
    assert.equal(await balance(purchase.accountId), left - 312);

    await spendOne(purchase.accountId, "spend:refund:2");
    await deliver(refunded(purchase, "evt_refund_full", CHARGE_CENTS));
    assert.equal(await balance(purchase.accountId), 0);
    const rows = await reversals(purchase.accountId);
    assert.deepEqual(rows.map((row) => [row.item, row.reference, row.balanceAfter]), [
      ["stripe_refund", "stripe:refund:evt_refund_half", left - 312],
      ["stripe_refund", "stripe:refund:evt_refund_full", 0],
    ]);
    assert.equal(rows[0]!.credits, -312);
    assert.ok(rows[1]!.credits < 0 && rows[1]!.credits > -313);
  });

  it("a refund after the credits were spent leaves the balance at zero, not below", async () => {
    const purchase = await buy("spent");
    await db.creditBalance.update({ where: { accountId: purchase.accountId }, data: { balance: 40 } });
    await deliver(refunded(purchase, "evt_refund_spent", CHARGE_CENTS));
    assert.equal(await balance(purchase.accountId), 0);
    assert.deepEqual((await reversals(purchase.accountId)).map((row) => row.credits), [-40]);
  });

  it("a refund of a charge no purchase made is ignored", async () => {
    const quiet = console.warn;
    console.warn = () => {};
    try {
      const response = await deliver(stripeEvent("evt_refund_unknown", "charge.refunded", chargeObject({ id: "ch_unknown", paymentIntent: "pi_unknown", amount: 500, refunded: 500 })));
      assert.deepEqual(response, { status: 200, corpo: { creditado: false } });
    } finally {
      console.warn = quiet;
    }
    assert.equal(await db.paymentReversal.count({ where: { chargeId: "ch_unknown" } }), 0);
  });
});

describe("Stripe disputes take back the credits and hold paid runs", () => {
  it("a dispute takes the purchase credits, refuses paid runs, and a won dispute gives them back and lifts the hold", async () => {
    const purchase = await buy("won");
    await deliver(dispute(purchase, "evt_dispute_open", "charge.dispute.created", "needs_response"));
    await deliver(dispute(purchase, "evt_dispute_open", "charge.dispute.created", "needs_response"));
    assert.equal(await balance(purchase.accountId), 0);
    assert.equal(await paymentsHeld(db, purchase.accountId), true);

    await grant(purchase.accountId, 50, "ajuste:won");
    const refused = await spendOne(purchase.accountId, "spend:won:1");
    assert.equal(refused.ok, false);
    assert.equal(await balance(purchase.accountId), 50);

    await deliver(dispute(purchase, "evt_dispute_won", "charge.dispute.closed", "won"));
    await deliver(dispute(purchase, "evt_dispute_won", "charge.dispute.closed", "won"));
    assert.equal(await balance(purchase.accountId), 675);
    assert.equal(await paymentsHeld(db, purchase.accountId), false);
    assert.equal((await spendOne(purchase.accountId, "spend:won:2")).ok, true);
    assert.deepEqual((await reversals(purchase.accountId)).map((row) => [row.item, row.credits]), [
      ["stripe_dispute", -625],
      ["stripe_dispute_won", 625],
    ]);
  });

  it("a lost dispute keeps the credits taken and the hold", async () => {
    const purchase = await buy("lost");
    await deliver(dispute(purchase, "evt_dispute_lost_open", "charge.dispute.created", "warning_needs_response"));
    await deliver(dispute(purchase, "evt_dispute_lost", "charge.dispute.closed", "lost"));
    await grant(purchase.accountId, 50, "ajuste:lost");
    assert.equal(await paymentsHeld(db, purchase.accountId), true);
    assert.equal((await spendOne(purchase.accountId, "spend:lost:1")).ok, false);
    assert.equal(await balance(purchase.accountId), 50);
    assert.deepEqual((await reversals(purchase.accountId)).map((row) => [row.item, row.credits]), [["stripe_dispute", -625]]);
  });

  it("a dispute after a partial refund only takes what the refund did not", async () => {
    const purchase = await buy("both");
    await deliver(refunded(purchase, "evt_both_refund", 540));
    charges.set(purchase.chargeId, { amount: CHARGE_CENTS, amountRefunded: 540, paymentIntentId: purchase.paymentIntent });
    await deliver(stripeEvent("evt_both_dispute", "charge.dispute.created", disputeObject({ id: "dp_both", charge: purchase.chargeId, paymentIntent: purchase.paymentIntent, amount: 540, status: "needs_response" })));
    assert.deepEqual((await reversals(purchase.accountId)).map((row) => row.credits), [-312, -313]);
    assert.equal(await balance(purchase.accountId), 0);
  });
});

describe("Stripe events that arrive out of order or more than once", () => {
  const PENDING = { status: 503, corpo: { creditado: false, motivo: "purchase_pending" } };

  it("a refund before the purchase asks Stripe to retry, and the retry takes the credits back", async () => {
    const purchase = await openCheckout("early_refund");
    const early = refunded(purchase, "evt_early_refund", CHARGE_CENTS);
    assert.deepEqual(await deliver(early), PENDING);
    assert.equal(await db.paymentReversal.count({ where: { chargeId: purchase.chargeId } }), 0);
    await pay("early_refund", purchase);
    assert.deepEqual(await deliver(early), { status: 200, corpo: { creditado: false, saldo: 0, motivo: "reversed" } });
    assert.equal(await balance(purchase.accountId), 0);
  });

  it("a dispute before the purchase asks Stripe to retry, and the retry holds the account", async () => {
    const purchase = await openCheckout("early_dispute");
    const early = dispute(purchase, "evt_early_dispute", "charge.dispute.created", "needs_response");
    assert.deepEqual(await deliver(early), PENDING);
    await pay("early_dispute", purchase);
    assert.equal((await deliver(early)).status, 200);
    assert.equal(await balance(purchase.accountId), 0);
    assert.equal(await paymentsHeld(db, purchase.accountId), true);
  });

  it("a won dispute before its opening waits for it, so the credits end where they started", async () => {
    const purchase = await buy("early_won");
    const won = dispute(purchase, "evt_early_won", "charge.dispute.closed", "won");
    assert.deepEqual(await deliver(won), PENDING);
    await deliver(dispute(purchase, "evt_late_open", "charge.dispute.created", "needs_response"));
    assert.equal(await balance(purchase.accountId), 0);
    assert.equal((await deliver(won)).status, 200);
    assert.equal(await balance(purchase.accountId), 625);
    assert.equal(await paymentsHeld(db, purchase.accountId), false);
  });

  it("a won dispute told by two events gives the credits back once", async () => {
    const purchase = await buy("won_twice");
    await deliver(dispute(purchase, "evt_wt_open", "charge.dispute.created", "needs_response"));
    await deliver(dispute(purchase, "evt_wt_won_1", "charge.dispute.closed", "won"));
    await deliver(dispute(purchase, "evt_wt_won_2", "charge.dispute.closed", "won"));
    assert.equal(await balance(purchase.accountId), 625);
  });

  it("a repeated opening after the dispute was won takes nothing and does not bring the hold back", async () => {
    const purchase = await buy("reopened");
    await deliver(dispute(purchase, "evt_ro_open_1", "charge.dispute.created", "needs_response"));
    await deliver(dispute(purchase, "evt_ro_won", "charge.dispute.closed", "won"));
    await deliver(dispute(purchase, "evt_ro_open_2", "charge.dispute.created", "needs_response"));
    assert.equal(await balance(purchase.accountId), 625);
    assert.equal(await paymentsHeld(db, purchase.accountId), false);
  });

  function halfDispute(purchase: Purchase, eventId: string, type: string, status: string) {
    return stripeEvent(eventId, type, disputeObject({ id: `dp_${purchase.chargeId}`, charge: purchase.chargeId, paymentIntent: purchase.paymentIntent, amount: 540, status }));
  }

  async function halfRefunded(name: string): Promise<Purchase> {
    const purchase = await buy(name);
    charges.set(purchase.chargeId, { amount: CHARGE_CENTS, amountRefunded: 540, paymentIntentId: purchase.paymentIntent });
    return purchase;
  }

  it("a won dispute keeps the refunded half taken in every order of the refund, the opening and the win", async () => {
    const deliverRefund = (p: Purchase, n: string) => deliver(refunded(p, `evt_${n}_refund`, 540));
    const deliverOpen = (p: Purchase, n: string) => deliver(halfDispute(p, `evt_${n}_open`, "charge.dispute.created", "needs_response"));
    const deliverWon = (p: Purchase, n: string) => deliver(halfDispute(p, `evt_${n}_won`, "charge.dispute.closed", "won"));
    const orders = {
      refund_open_won: [deliverRefund, deliverOpen, deliverWon],
      open_refund_won: [deliverOpen, deliverRefund, deliverWon],
      open_won_refund: [deliverOpen, deliverWon, deliverRefund],
    };
    const ends: Record<string, number> = {};
    for (const [name, steps] of Object.entries(orders)) {
      const purchase = await halfRefunded(name);
      for (const step of steps) await step(purchase, name);
      ends[name] = await balance(purchase.accountId);
    }
    assert.deepEqual(ends, { refund_open_won: 313, open_refund_won: 313, open_won_refund: 313 });
  });

  it("a refund of the other half after a lost half dispute takes the rest of the purchase", async () => {
    const purchase = await buy("lost_then_refund");
    await deliver(halfDispute(purchase, "evt_ltr_open", "charge.dispute.created", "needs_response"));
    await deliver(halfDispute(purchase, "evt_ltr_lost", "charge.dispute.closed", "lost"));
    assert.equal(await balance(purchase.accountId), 313);
    await deliver(refunded(purchase, "evt_ltr_refund", 540));
    assert.equal(await balance(purchase.accountId), 0);
  });
});
