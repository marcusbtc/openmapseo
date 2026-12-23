import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { after, describe, it, mock } from "node:test";

import Stripe from "stripe";

import { prepareDatabase, setTestEnvironment, stubNextRequest } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();
const { directory, root } = prepareDatabase("delete-plans-");
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { deleteAccountAfterPlans } = await import("./delete-account");
const { hasCancellablePlan } = await import("@/features/billing/stripe/cancel-plans");
const { receiveWebhook } = await import("@/features/billing/stripe/credit");
const { handleStripeEvent } = await import("@/features/billing/stripe/offer-events");
const { purchaseIdsOfPayment } = await import("@/features/billing/stripe/offer-stripe");
const { prismaReversalStore } = await import("@/features/billing/stripe/reversal-store");
const { accountExists, prismaCreditStore } = await import("@/features/billing/stripe/store");
const { prismaSubscriptionStore } = await import("@/features/billing/stripe/subscription-store");

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

let serial = 0;

async function accountWith(subscriptions: Array<{ id: string; status: string }>) {
  serial += 1;
  const account = await db.account.create({ data: { name: `Shop ${serial}` } });
  const customerId = `cus_${serial}`;
  await db.stripeCustomer.create({ data: { accountId: account.id, customerId } });
  for (const row of subscriptions) await db.billingSubscription.create({ data: { id: `${row.id}_${serial}`, accountId: account.id, customerId, status: row.status } });
  return { accountId: account.id, customerId, id: (name: string) => `${name}_${serial}` };
}

const exists = async (accountId: string) => Boolean(await db.account.findUnique({ where: { id: accountId } }));

function missing(): Error {
  return Object.assign(new Error("No such subscription"), { code: "resource_missing", statusCode: 404 });
}

type FakeCheckout = { accountId: string; status: string; customerId: string | null; paidWith?: string };

const noCheckouts = { openCheckouts: async () => [], expireCheckout: async () => undefined, checkout: async () => ({ status: "expired", customerId: null }) };

function fakeStripe(remote: Map<string, { customerId: string; status: string }>, accountId: string, failOn: Set<string> = new Set(), checkouts = new Map<string, FakeCheckout>()) {
  const calls: string[] = [];
  return {
    calls,
    stripe: {
      async openCheckouts() {
        calls.push("checkouts");
        return [...checkouts].filter(([, row]) => row.status === "open").map(([id, row]) => ({ id, accountId: row.accountId }));
      },
      async expireCheckout(sessionId: string) {
        calls.push(`expire:${sessionId}`);
        const row = checkouts.get(sessionId)!;
        if (row.paidWith) {
          row.status = "complete";
          remote.set(row.paidWith, { customerId: row.customerId!, status: "active" });
        }
        if (row.status !== "open" || failOn.has(sessionId)) throw new Error("Only open sessions can be expired");
        row.status = "expired";
      },
      async checkout(sessionId: string) {
        calls.push(`checkout:${sessionId}`);
        const row = checkouts.get(sessionId)!;
        return { status: row.status, customerId: row.customerId };
      },
      async list(customerId: string) {
        calls.push(`list:${customerId}`);
        return [...remote].filter(([, row]) => row.customerId === customerId).map(([id, row]) => ({ id, status: row.status }));
      },
      async cancel(subscriptionId: string) {
        calls.push(`cancel:${subscriptionId}`);
        assert.equal(await exists(accountId), true, "the account must still exist while a plan is canceled");
        if (failOn.has(subscriptionId)) throw Object.assign(new Error("Stripe is down"), { statusCode: 500 });
        const row = remote.get(subscriptionId);
        if (!row || row.status === "canceled") throw missing();
        row.status = "canceled";
      },
    },
  };
}

describe("deleting an account cancels its plans first", () => {
  it("cancels every live plan stored or known to Stripe, then deletes the account", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }, { id: "sub_old", status: "canceled" }]);
    const remote = new Map([
      [account.id("sub_a"), { customerId: account.customerId, status: "active" }],
      [account.id("sub_b"), { customerId: account.customerId, status: "past_due" }],
      [account.id("sub_c"), { customerId: account.customerId, status: "paused" }],
      [account.id("sub_old"), { customerId: account.customerId, status: "canceled" }],
    ]);
    const fake = fakeStripe(remote, account.accountId);
    const order: string[] = [];
    const outcome = await deleteAccountAfterPlans(account.accountId, fake.stripe, async () => {
      order.push("sign-out");
    });
    assert.equal(outcome, "deleted");
    assert.equal(await exists(account.accountId), false);
    assert.deepEqual(fake.calls.filter((call) => call.startsWith("cancel:")).sort(), [`cancel:${account.id("sub_a")}`, `cancel:${account.id("sub_b")}`, `cancel:${account.id("sub_c")}`].sort());
    assert.deepEqual([...remote.values()].map((row) => row.status), ["canceled", "canceled", "canceled", "canceled"]);
    assert.deepEqual(order, ["sign-out"]);
  });

  it("keeps the account and signs nobody out when Stripe refuses", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }]);
    const remote = new Map([[account.id("sub_a"), { customerId: account.customerId, status: "active" }]]);
    let signedOut = false;
    const outcome = await deleteAccountAfterPlans(account.accountId, fakeStripe(remote, account.accountId, new Set([account.id("sub_a")])).stripe, async () => {
      signedOut = true;
    });
    assert.equal(outcome, "plan_not_canceled");
    assert.equal(await exists(account.accountId), true);
    assert.equal(signedOut, false);
    assert.equal(await db.billingSubscription.count({ where: { accountId: account.accountId } }), 1);
  });

  it("keeps the account when Stripe does not answer the list", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }]);
    const stripe = {
      ...noCheckouts,
      list: async () => {
        throw Object.assign(new Error("timeout"), { type: "StripeConnectionError" });
      },
      cancel: async () => undefined,
    };
    assert.equal(await deleteAccountAfterPlans(account.accountId, stripe), "plan_not_canceled");
    assert.equal(await exists(account.accountId), true);
  });

  it("finishes on a retry after a plan was canceled the first time", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }, { id: "sub_b", status: "active" }, { id: "sub_gone", status: "active" }]);
    const remote = new Map([
      [account.id("sub_a"), { customerId: account.customerId, status: "active" }],
      [account.id("sub_b"), { customerId: account.customerId, status: "active" }],
    ]);
    const first = await deleteAccountAfterPlans(account.accountId, fakeStripe(remote, account.accountId, new Set([account.id("sub_b")])).stripe);
    assert.equal(first, "plan_not_canceled");
    assert.equal(await exists(account.accountId), true);
    const retry = fakeStripe(remote, account.accountId);
    assert.equal(await deleteAccountAfterPlans(account.accountId, retry.stripe), "deleted");
    assert.equal(await exists(account.accountId), false);
    assert.equal(remote.get(account.id("sub_a"))?.status, "canceled");
    assert.deepEqual(retry.calls.filter((call) => call.startsWith("cancel:")).sort(), [`cancel:${account.id("sub_b")}`, `cancel:${account.id("sub_gone")}`].sort());
  });

  it("deletes an account without billing and calls nothing", async () => {
    serial += 1;
    const account = await db.account.create({ data: { name: `Plain ${serial}` } });
    assert.equal(await hasCancellablePlan(db, account.id), false);
    assert.equal(await deleteAccountAfterPlans(account.id, null), "deleted");
    assert.equal(await exists(account.id), false);
  });

  it("refuses to delete a live plan when Stripe is not set up", async () => {
    const account = await accountWith([{ id: "sub_a", status: "trialing" }]);
    assert.equal(await hasCancellablePlan(db, account.accountId), true);
    assert.equal(await deleteAccountAfterPlans(account.accountId, null), "plan_not_canceled");
    assert.equal(await exists(account.accountId), true);
  });

  it("keeps the account when its plan lives in live mode and the key is a test key", async () => {
    const otherMode = (mode: string, key: string) => async (id: string) => {
      throw new Stripe.errors.StripeInvalidRequestError({ type: "invalid_request_error", code: "resource_missing", statusCode: 404, message: `No such object: '${id}'; a similar object exists in ${mode} mode, but a ${key} mode key was used to make this request.` });
    };
    const live = await accountWith([{ id: "sub_a", status: "active" }]);
    assert.equal(await deleteAccountAfterPlans(live.accountId, { ...noCheckouts, list: otherMode("live", "test"), cancel: otherMode("live", "test") }), "plan_not_canceled");
    assert.equal(await exists(live.accountId), true);
    const test = await accountWith([{ id: "sub_a", status: "active" }]);
    assert.equal(await deleteAccountAfterPlans(test.accountId, { ...noCheckouts, list: otherMode("test", "live"), cancel: otherMode("test", "live") }), "deleted");
    assert.equal(await exists(test.accountId), false);
  });

  it("closes the account's open checkouts before it lists and cancels the plans", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }]);
    const remote = new Map([[account.id("sub_a"), { customerId: account.customerId, status: "active" }]]);
    const checkouts = new Map<string, FakeCheckout>([
      [account.id("cs_open"), { accountId: account.accountId, status: "open", customerId: null }],
      [account.id("cs_paid"), { accountId: account.accountId, status: "open", customerId: account.id("cus_new"), paidWith: account.id("sub_new") }],
      [account.id("cs_other"), { accountId: "someone_else", status: "open", customerId: null }],
    ]);
    const fake = fakeStripe(remote, account.accountId, new Set(), checkouts);
    assert.equal(await deleteAccountAfterPlans(account.accountId, fake.stripe), "deleted");
    assert.equal(await exists(account.accountId), false);
    assert.deepEqual([...checkouts.values()].map((row) => row.status), ["expired", "complete", "open"]);
    assert.equal(remote.get(account.id("sub_new"))?.status, "canceled");
    assert.equal(remote.get(account.id("sub_a"))?.status, "canceled");
    const firstList = fake.calls.findIndex((call) => call.startsWith("list:"));
    assert.ok(fake.calls.findLastIndex((call) => call.startsWith("expire:") || call.startsWith("checkout:")) < firstList);
    assert.ok(!fake.calls.includes(`expire:${account.id("cs_other")}`));
  });

  it("keeps the account when Stripe does not close a checkout", async () => {
    const account = await accountWith([]);
    const checkouts = new Map<string, FakeCheckout>([[account.id("cs_open"), { accountId: account.accountId, status: "open", customerId: null }]]);
    const fake = fakeStripe(new Map(), account.accountId, new Set([account.id("cs_open")]), checkouts);
    assert.equal(await deleteAccountAfterPlans(account.accountId, fake.stripe), "plan_not_canceled");
    assert.equal(await exists(account.accountId), true);
    assert.equal(checkouts.get(account.id("cs_open"))?.status, "open");
  });
});

describe("Stripe events that arrive after the account is gone", () => {
  const SECRET = "whsec_test_deleted";

  type Options = { status?: string; cancelPlan?: (subscriptionId: string) => Promise<void>; purchaseIds?: (paymentIntentId: string) => Promise<string[]> };

  async function deliver(event: object, subscription: { id: string; accountId: string; customerId: string }, options: Options = {}) {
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
            invoice: async (id) => ({
              id,
              status: "paid",
              amountPaid: 2000,
              billingReason: "subscription_cycle",
              subscriptionId: subscription.id,
              customerId: subscription.customerId,
              accountId: subscription.accountId,
              locale: "en",
              customerEmail: "buyer@example.com",
              lines: [{ metadata: { kind: "subscription", plan: "omseo_sub_1250_monthly", credits: "1250" }, lookupKey: null, quantity: 1, amount: 2000 }],
            }),
            subscription: async () => ({ ...subscription, status: options.status ?? "canceled", cancelAtPeriodEnd: false, currentPeriodEnd: null, planId: null, credits: null }),
            cancelPlan: options.cancelPlan ?? (async () => assert.fail("no plan may be canceled")),
            percent: 0,
            reversals: { store: prismaReversalStore(db), charge: async () => null, purchaseIds: options.purchaseIds ?? (async () => []) },
          },
          parsed,
        ),
    });
  }

  it("accepts a late subscription or invoice event and recreates nothing", async () => {
    const account = await accountWith([{ id: "sub_a", status: "active" }]);
    const subscription = { id: account.id("sub_a"), accountId: account.accountId, customerId: account.customerId };
    assert.equal(await deleteAccountAfterPlans(account.accountId, fakeStripe(new Map(), account.accountId).stripe), "deleted");
    const deleted = await deliver({ id: `evt_del_${serial}`, type: "customer.subscription.deleted", livemode: false, data: { object: { id: subscription.id } } }, subscription);
    const paid = await deliver({ id: `evt_paid_${serial}`, type: "invoice.paid", livemode: false, data: { object: { id: `in_${serial}`, subscription: subscription.id } } }, subscription);
    assert.equal(deleted.status, 200);
    assert.equal(paid.status, 200);
    assert.equal(await exists(account.accountId), false);
    assert.equal(await db.billingSubscription.count({ where: { accountId: account.accountId } }), 0);
    assert.equal(await db.stripeCustomer.count({ where: { accountId: account.accountId } }), 0);
    assert.equal(await db.creditBalance.count({ where: { accountId: account.accountId } }), 0);
    assert.equal(await db.stripeEvent.count({ where: { accountId: account.accountId } }), 0);
  });

  it("accepts a late refund of a payment made before the account was deleted", async () => {
    const live = await accountWith([]);
    const gone = await accountWith([{ id: "sub_a", status: "active" }]);
    const invoiceId = `in_gone_${serial}`;
    await db.stripeEvent.create({ data: { eventId: `evt_old_${serial}`, sessionId: invoiceId, accountId: gone.accountId, packId: "plan", credits: 1250 } });
    const owner = (accountId: string) => ({ parent: { subscription_details: { metadata: { accountId } } } });
    const payments = new Map([
      ["pi_gone", { sessions: [{ id: `cs_gone_${serial}`, metadata: { accountId: gone.accountId }, client_reference_id: null }], invoices: [{ id: invoiceId, ...owner(gone.accountId) }] }],
      ["pi_live", { sessions: [{ id: `cs_live_${serial}`, metadata: {}, client_reference_id: live.accountId }], invoices: [{ id: `in_live_${serial}`, ...owner(live.accountId) }] }],
    ]);
    const client = {
      checkout: { sessions: { list: async (params: { payment_intent: string }) => ({ data: payments.get(params.payment_intent)?.sessions ?? [] }) } },
      invoicePayments: {
        list: async (params: { payment: { payment_intent: string }; expand?: string[] }) => ({
          data: (payments.get(params.payment.payment_intent)?.invoices ?? []).map((invoice) => ({ invoice: params.expand?.includes("data.invoice") ? invoice : invoice.id })),
        }),
      },
    } as unknown as Stripe;
    const purchaseIds = (paymentIntentId: string) => purchaseIdsOfPayment(client, paymentIntentId, (accountId) => accountExists(db, accountId));
    assert.deepEqual(await purchaseIds("pi_live"), [`cs_live_${serial}`, `in_live_${serial}`]);
    assert.equal(await deleteAccountAfterPlans(gone.accountId, fakeStripe(new Map(), gone.accountId).stripe), "deleted");
    const charge = { id: `ch_${serial}`, amount: 2000, amount_refunded: 2000, payment_intent: "pi_gone" };
    const refunded = await deliver({ id: `evt_refund_${serial}`, type: "charge.refunded", livemode: false, data: { object: charge } }, { id: gone.id("sub_a"), accountId: gone.accountId, customerId: gone.customerId }, { purchaseIds });
    assert.equal(refunded.status, 200);
    assert.equal(await db.paymentReversal.count({ where: { accountId: gone.accountId } }), 0);
    assert.equal(await db.creditBalance.count({ where: { accountId: gone.accountId } }), 0);
  });

  it("cancels a plan that a checkout opened before the deletion creates afterwards", async () => {
    serial += 1;
    const account = await db.account.create({ data: { name: `Late ${serial}` } });
    assert.equal(await deleteAccountAfterPlans(account.id, fakeStripe(new Map(), account.id).stripe), "deleted");
    const subscription = { id: `sub_late_${serial}`, accountId: account.id, customerId: `cus_late_${serial}` };
    const session = { id: `cs_late_${serial}`, mode: "subscription", client_reference_id: account.id, metadata: { accountId: account.id, kind: "subscription" }, subscription: subscription.id, invoice: `in_late_${serial}`, payment_status: "paid" };
    const event = { id: `evt_late_${serial}`, type: "checkout.session.completed", livemode: false, data: { object: session } };
    const canceled: string[] = [];
    await assert.rejects(deliver(event, subscription, { status: "active", cancelPlan: async () => Promise.reject(new Error("Stripe is down")) }));
    const errors = mock.method(console, "error", () => undefined);
    const retried = await deliver(event, subscription, { status: "active", cancelPlan: async (id) => void canceled.push(id) });
    errors.mock.restore();
    assert.equal(retried.status, 200);
    assert.deepEqual(canceled, [subscription.id]);
    const lines = errors.mock.calls.map((call) => call.arguments.map(String).join(" "));
    assert.equal(lines.filter((line) => line.includes(event.id)).length, 1);
    assert.ok(lines.every((line) => !line.includes("buyer@example.com")));
    assert.equal(await db.billingSubscription.count({ where: { id: subscription.id } }), 0);
    assert.equal(await db.creditBalance.count({ where: { accountId: account.id } }), 0);
  });

  it("never cancels the plan of an account that exists or that carries no account id", async () => {
    const account = await accountWith([]);
    const subscription = { id: account.id("sub_live"), accountId: account.accountId, customerId: account.customerId };
    const updated = await deliver({ id: `evt_upd_${serial}`, type: "customer.subscription.updated", livemode: false, data: { object: { id: subscription.id } } }, subscription, { status: "active" });
    assert.equal(updated.status, 200);
    assert.equal(await db.billingSubscription.count({ where: { id: subscription.id, status: "active" } }), 1);
    const foreign = { id: account.id("sub_foreign"), accountId: "", customerId: "cus_foreign" };
    const unknown = await deliver({ id: `evt_foreign_${serial}`, type: "customer.subscription.updated", livemode: false, data: { object: { id: foreign.id } } }, foreign, { status: "active" });
    assert.equal(unknown.status, 200);
  });
});
