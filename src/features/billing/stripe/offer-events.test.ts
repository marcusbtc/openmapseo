import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { APPROVED_PACKS } from "@/features/gbp/prices";

import type { CreditStore } from "./credit";
import { decideInvoiceCredit, decidePaygCredit, handleStripeEvent, type OfferDeps, type PaidInvoice, type SubscriptionState } from "./offer-events";

const PLAN_LINE = { metadata: { app: "openmapseo", kind: "subscription", plan: "omseo_sub_1250_monthly", credits: "1250" }, lookupKey: "omseo_sub_1250_monthly", quantity: 1, amount: 2000 };
const FEE_LINE = { metadata: {}, lookupKey: null, quantity: 1, amount: 160 };

function invoice(over: Partial<PaidInvoice> = {}): PaidInvoice {
  return { id: "in_1", status: "paid", amountPaid: 2160, billingReason: "subscription_create", subscriptionId: "sub_1", customerId: "cus_1", accountId: "acc", locale: "en", customerEmail: "a@b.c", lines: [PLAN_LINE, FEE_LINE], ...over };
}

function memoryStore() {
  const credited = new Map<string, number>();
  let balance = 0;
  const store: CreditStore = {
    async credit(input) {
      if (credited.has(input.sessionId)) return { kind: "ja_creditado", balance };
      credited.set(input.sessionId, input.credits);
      balance += input.credits;
      return { kind: "creditado", balance };
    },
  };
  return { store, credited, balance: () => balance };
}

function deps(invoices: Record<string, PaidInvoice>, subscription: SubscriptionState | null = null) {
  const memory = memoryStore();
  const saved: Array<SubscriptionState & { checkoutSessionId?: string | null; firstInvoiceId?: string | null }> = [];
  const customers: Array<[string, string]> = [];
  const value: OfferDeps = {
    store: memory.store,
    subscriptions: {
      async save(state) {
        saved.push(state);
      },
      async saveCustomer(accountId, customerId) {
        customers.push([accountId, customerId]);
      },
      accountExists: async () => true,
    },
    session: async () => ({}),
    invoice: async (id) => invoices[id] ?? null,
    subscription: async () => subscription,
    cancelPlan: async () => assert.fail("no plan may be canceled"),
    percent: 8,
    reversals: {
      store: {
        findPurchase: async () => null,
        findDispute: async () => null,
        reverse: async () => ({ applied: false, balance: 0, credits: 0 }),
      },
      charge: async () => null,
      purchaseIds: async () => [],
    },
  };
  return { value, memory, saved, customers };
}

const SUBSCRIPTION: SubscriptionState = { id: "sub_1", accountId: "acc", customerId: "cus_1", status: "active", cancelAtPeriodEnd: false, currentPeriodEnd: new Date("2027-01-16T00:00:00Z"), planId: "omseo_sub_1250_monthly", credits: 1250 };

describe("pay as you go credit", () => {
  const session = { sessionId: "cs_test_1", paymentStatus: "paid", accountId: "acc", paidCents: 1080, metadata: { kind: "payg", amountUsd: "10", credits: "625", feeCents: "80" }, locale: "en", customerEmail: "" };

  it("credits the amount at the plan rate when the total matches the amount plus the fee", () => {
    assert.deepEqual(decidePaygCredit(session, 8), { tipo: "creditar", credits: 625, accountId: "acc", amountCents: 1000 });
    assert.equal(decidePaygCredit({ ...session, paidCents: 1000 }, 8).tipo, "creditar");
  });

  it("refuses a total that does not match, an amount under the minimum and an unpaid session", () => {
    assert.deepEqual(decidePaygCredit({ ...session, paidCents: 900 }, 8), { tipo: "recusar", motivo: "valor" });
    assert.deepEqual(decidePaygCredit({ ...session, metadata: { ...session.metadata, amountUsd: "9" } }, 8), { tipo: "recusar", motivo: "valor" });
    assert.deepEqual(decidePaygCredit({ ...session, metadata: { ...session.metadata, credits: "" } }, 8), { tipo: "recusar", motivo: "metadata" });
    assert.deepEqual(decidePaygCredit({ ...session, accountId: "" }, 8), { tipo: "recusar", motivo: "conta" });
    assert.deepEqual(decidePaygCredit({ ...session, paymentStatus: "unpaid" }, 8), { tipo: "ignorar" });
  });
});

describe("monthly plan invoice credit", () => {
  it("credits the plan on the first invoice and on every renewal", () => {
    assert.deepEqual(decideInvoiceCredit(invoice()), { tipo: "creditar", credits: 1250, accountId: "acc", planId: "omseo_sub_1250_monthly" });
    assert.equal(decideInvoiceCredit(invoice({ billingReason: "subscription_cycle" })).tipo, "creditar");
  });

  it("ignores unpaid, proration and one-off invoices and refuses one without a plan line", () => {
    assert.deepEqual(decideInvoiceCredit(invoice({ status: "open" })), { tipo: "ignorar" });
    assert.deepEqual(decideInvoiceCredit(invoice({ billingReason: "subscription_update" })), { tipo: "ignorar" });
    assert.deepEqual(decideInvoiceCredit(invoice({ subscriptionId: null })), { tipo: "ignorar" });
    assert.deepEqual(decideInvoiceCredit(invoice({ lines: [FEE_LINE] })), { tipo: "recusar", motivo: "pacote" });
    assert.deepEqual(decideInvoiceCredit(invoice({ accountId: "" })), { tipo: "recusar", motivo: "conta" });
  });
});

describe("stripe events for plans and pay as you go", () => {
  it("a subscription checkout saves the plan and the customer and credits the first invoice once", async () => {
    const run = deps({ in_1: invoice() }, SUBSCRIPTION);
    const completed = { id: "evt_1", type: "checkout.session.completed", data: { object: { id: "cs_test_sub", mode: "subscription", subscription: "sub_1", invoice: "in_1", customer: "cus_1", metadata: { accountId: "acc", kind: "subscription" } } } };
    assert.deepEqual(await handleStripeEvent(run.value, completed), { tipo: "creditado", saldo: 1250, creditos: 1250 });
    assert.equal(run.saved[0]?.checkoutSessionId, "cs_test_sub");
    assert.equal(run.saved[0]?.firstInvoiceId, "in_1");
    assert.deepEqual(run.customers[0], ["acc", "cus_1"]);
    const paid = { id: "evt_2", type: "invoice.paid", data: { object: { id: "in_1", parent: { subscription_details: { subscription: "sub_1" } } } } };
    assert.deepEqual(await handleStripeEvent(run.value, paid), { tipo: "ja_creditado", saldo: 1250 });
    assert.deepEqual(await handleStripeEvent(run.value, paid), { tipo: "ja_creditado", saldo: 1250 });
  });

  it("a renewal invoice adds the plan credits again", async () => {
    const run = deps({ in_1: invoice(), in_2: invoice({ id: "in_2", billingReason: "subscription_cycle" }) }, SUBSCRIPTION);
    for (const [eventId, invoiceId] of [["evt_a", "in_1"], ["evt_b", "in_2"], ["evt_b", "in_2"]]) {
      await handleStripeEvent(run.value, { id: eventId, type: "invoice.paid", data: { object: { id: invoiceId, parent: { subscription_details: { subscription: "sub_1" } } } } });
    }
    assert.equal(run.memory.balance(), 2500);
  });

  it("a pay-as-you-go checkout credits the session and remembers the customer", async () => {
    const run = deps({});
    const event = { id: "evt_p", type: "checkout.session.completed", data: { object: { id: "cs_test_p", mode: "payment", payment_status: "paid", amount_total: 1080, customer: "cus_9", metadata: { accountId: "acc", kind: "payg", amountUsd: "10", credits: "625", feeCents: "80" } } } };
    assert.deepEqual(await handleStripeEvent(run.value, event), { tipo: "creditado", saldo: 625, creditos: 625 });
    assert.deepEqual(run.customers, [["acc", "cus_9"]]);
  });

  it("a subscription change only saves the status", async () => {
    const run = deps({}, { ...SUBSCRIPTION, status: "canceled" });
    assert.deepEqual(await handleStripeEvent(run.value, { id: "evt_d", type: "customer.subscription.deleted", data: { object: { id: "sub_1" } } }), { tipo: "ignorado" });
    assert.equal(run.saved[0]?.status, "canceled");
    assert.equal(run.memory.balance(), 0);
  });

  it("a checkout without the pay-as-you-go mark still goes through the legacy pack path", async () => {
    const run = deps({});
    const legacy = { id: "evt_l", type: "checkout.session.completed", data: { object: { id: "cs_test_legacy", mode: "payment", payment_status: "paid", amount_total: 756, metadata: { accountId: "acc", lookupKey: APPROVED_PACKS[0].id } } } };
    assert.deepEqual(await handleStripeEvent(run.value, legacy), { tipo: "recusado", motivo: "metadata" });
  });
});
