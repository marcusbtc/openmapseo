import assert from "node:assert/strict";
import { describe, it } from "node:test";
import Stripe from "stripe";

import { packById } from "@/features/gbp/prices";

import { type CreditStore, type CreditedPurchase, creditCheckout, metadataCredits, receiveWebhook } from "./credit";

const SECRET = "whsec_teste";

function event(partial: {
  id?: string;
  sessionId?: string;
  tipo?: string;
  paymentStatus?: string;
  cents?: number;
  accountId?: string;
  lookupKey?: string;
  priceMeta?: Record<string, string> | null;
  productMeta?: Record<string, string>;
  withoutItems?: boolean;
}) {
  const priceMeta = partial.priceMeta === undefined ? { app: "opengbp", pack: "credits_350", credits: "350" } : partial.priceMeta;
  return {
    id: partial.id ?? "evt_7",
    object: "event",
    type: partial.tipo ?? "checkout.session.completed",
    data: {
      object: {
        id: partial.sessionId ?? "cs_7",
        object: "checkout.session",
        mode: "payment",
        payment_status: partial.paymentStatus ?? "paid",
        amount_total: partial.cents ?? 700,
        client_reference_id: partial.accountId ?? "conta-1",
        metadata: { accountId: partial.accountId ?? "conta-1" },
        ...(partial.withoutItems
          ? {}
          : {
              line_items: {
                data: [
                  {
                    price: {
                      id: "price_resolvido",
                      lookup_key: partial.lookupKey ?? "opengbp_credits_350",
                      metadata: priceMeta ?? {},
                      product: { metadata: partial.productMeta ?? {} },
                    },
                  },
                ],
              },
            }),
      },
    },
  };
}

function memoryStore(): CreditStore & { saldo(accountId: string): number } {
  const balances = new Map<string, number>();
  const events = new Set<string>();
  const sessions = new Set<string>();
  const refs = new Set<string>();
  return {
    saldo(accountId) {
      return balances.get(accountId) ?? 0;
    },
    async credit(input) {
      const keyRef = `${input.accountId}:${input.reference}`;
      if (events.has(input.eventId) || sessions.has(input.sessionId) || refs.has(keyRef)) {
        return { kind: "ja_creditado", balance: balances.get(input.accountId) ?? 0 };
      }
      const balance = (balances.get(input.accountId) ?? 0) + input.credits;
      balances.set(input.accountId, balance);
      events.add(input.eventId);
      sessions.add(input.sessionId);
      refs.add(keyRef);
      return { kind: "creditado", balance };
    },
  };
}

describe("webhook credit", () => {
  it("reads 350 from the price metadata and the same event does not add again", async () => {
    assert.equal(metadataCredits({ credits: "350" }, {}), 350);
    assert.equal(packById("opengbp_credits_350")?.credits, 350);
    const store = memoryStore();
    const raw = event({});
    const first = await creditCheckout(store, raw);
    const second = await creditCheckout(store, raw);
    assert.deepEqual(first, { tipo: "creditado", saldo: 350, creditos: 350 });
    assert.deepEqual(second, { tipo: "ja_creditado", saldo: 350 });
    assert.equal(store.saldo("conta-1"), 350);
  });

  it("reads the credits from the product when the price lacks the field", async () => {
    const store = memoryStore();
    const result = await creditCheckout(
      store,
      event({
        id: "evt_prod",
        sessionId: "cs_prod",
        priceMeta: { app: "opengbp", pack: "credits_1250" },
        productMeta: { app: "opengbp", pack: "credits_1250", credits: "1250" },
        lookupKey: "opengbp_credits_1250",
        cents: 2000,
      }),
    );
    assert.deepEqual(result, { tipo: "creditado", saldo: 1250, creditos: 1250 });
  });

  it("does not add again when another event arrives for the same session", async () => {
    const store = memoryStore();
    await creditCheckout(store, event({ id: "evt_a" }));
    const second = await creditCheckout(store, event({ id: "evt_b" }));
    assert.deepEqual(second, { tipo: "ja_creditado", saldo: 350 });
    assert.equal(store.saldo("conta-1"), 350);
  });

  it("does not credit an unpaid session or metadata that is not the pack", async () => {
    const store = memoryStore();
    const unpaid = await creditCheckout(store, event({ paymentStatus: "unpaid" }));
    const swapped = await creditCheckout(
      store,
      event({ id: "evt_x", sessionId: "cs_x", priceMeta: { app: "opengbp", pack: "credits_350", credits: "351" } }),
    );
    assert.equal(unpaid.tipo, "ignorado");
    assert.equal(swapped.tipo, "recusado");
    assert.equal(store.saldo("conta-1"), 0);
  });

  it("fetches the price when the event does not carry the items yet", async () => {
    const store = memoryStore();
    let searches = 0;
    const result = await creditCheckout(store, event({ withoutItems: true }), async () => {
      searches += 1;
      return event({}).data.object;
    });
    assert.equal(searches, 1);
    assert.deepEqual(result, { tipo: "creditado", saldo: 350, creditos: 350 });
  });

  it("fails when Stripe cannot give the price, so the purchase is delivered again", async () => {
    const store = memoryStore();
    await assert.rejects(creditCheckout(store, event({ withoutItems: true }), async () => Promise.reject(new Error("Stripe is down"))), /Stripe is down/);
    assert.equal(store.saldo("conta-1"), 0);
  });

  it("checks the secret and rejects a wrong signature without crediting", async () => {
    const stripe = new Stripe("sk_test_local");
    const raw = event({});
    const body = JSON.stringify(raw);
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
    const store = memoryStore();
    let calls = 0;
    const verify = (payload: string, header: string, secret: string) => {
      calls += 1;
      return stripe.webhooks.constructEvent(payload, header, secret);
    };
    const bad = await receiveWebhook({
      corpo: body,
      assinatura: signature,
      segredo: "whsec_outro",
      verificar: verify,
      creditar: (e) => creditCheckout(store, e),
    });
    const good = await receiveWebhook({
      corpo: body,
      assinatura: signature,
      segredo: SECRET,
      verificar: verify,
      creditar: (e) => creditCheckout(store, e),
    });
    const repeated = await receiveWebhook({
      corpo: body,
      assinatura: signature,
      segredo: SECRET,
      verificar: verify,
      creditar: (e) => creditCheckout(store, e),
    });
    const withoutSecret = await receiveWebhook({
      corpo: body,
      assinatura: signature,
      segredo: "",
      verificar: verify,
      creditar: (e) => creditCheckout(store, e),
    });
    assert.equal(bad.status, 400);
    assert.equal(good.status, 200);
    assert.equal(good.corpo.creditado, true);
    assert.equal(good.corpo.saldo, 350);
    assert.equal(repeated.corpo.creditado, false);
    assert.equal(repeated.corpo.saldo, 350);
    assert.equal(withoutSecret.status, 500);
    assert.equal(store.saldo("conta-1"), 350);
    assert.equal(calls, 3);
  });
  it("only credits events in the same mode as the key (livemode)", async () => {
    const stripe = new Stripe("sk_test_local");
    const verify = (payload: string, header: string, secret: string) => stripe.webhooks.constructEvent(payload, header, secret);
    const signed = (livemode: boolean | undefined, id: string) => {
      const raw = { ...event({ id, sessionId: `cs_${id}` }), ...(livemode === undefined ? {} : { livemode }) };
      const body = JSON.stringify(raw);
      return { corpo: body, assinatura: stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET }) };
    };
    const store = memoryStore();
    const credit = (e: unknown) => creditCheckout(store, e);

    const testInLive = await receiveWebhook({ live: true, segredo: SECRET, verificar: verify, creditar: credit, ...signed(false, "evt_a") });
    assert.deepEqual(testInLive, { status: 200, corpo: { creditado: false, motivo: "modo" } });
    const withoutField = await receiveWebhook({ live: true, segredo: SECRET, verificar: verify, creditar: credit, ...signed(undefined, "evt_b") });
    assert.equal(withoutField.corpo.motivo, "modo");
    const withoutKey = await receiveWebhook({ live: null, segredo: SECRET, verificar: verify, creditar: credit, ...signed(true, "evt_c") });
    assert.deepEqual(withoutKey, { status: 503, corpo: { creditado: false, motivo: "chave" } });
    const liveInTest = await receiveWebhook({ live: false, segredo: SECRET, verificar: verify, creditar: credit, ...signed(true, "evt_f") });
    assert.deepEqual(liveInTest, { status: 503, corpo: { creditado: false, motivo: "modo" } });
    assert.equal(store.saldo("conta-1"), 0);

    const liveNoLive = await receiveWebhook({ live: true, segredo: SECRET, verificar: verify, creditar: credit, ...signed(true, "evt_d") });
    assert.equal(liveNoLive.corpo.creditado, true);
    const testInTest = await receiveWebhook({ live: false, segredo: SECRET, verificar: verify, creditar: credit, ...signed(false, "evt_e") });
    assert.equal(testInTest.corpo.creditado, true);
    assert.equal(store.saldo("conta-1"), 700);
  });
});

describe("credit with a processing fee", () => {
  const fresh = (): CreditStore => {
    const seen = new Set<string>();
    return {
      async credit(input) {
        if (seen.has(input.sessionId)) return { kind: "ja_creditado", balance: 350 };
        seen.add(input.sessionId);
        return { kind: "creditado", balance: 350 };
      },
    };
  };

  it("credits the pack when the total is the pack plus the fee", async () => {
    assert.equal((await creditCheckout(fresh(), event({ cents: 756 }), undefined, 8)).tipo, "creditado");
    assert.equal((await creditCheckout(fresh(), event({ cents: 700 }), undefined, 8)).tipo, "creditado");
  });

  it("refuses any other total", async () => {
    assert.deepEqual(await creditCheckout(fresh(), event({ cents: 756 })), { tipo: "recusado", motivo: "valor" });
    assert.deepEqual(await creditCheckout(fresh(), event({ cents: 755 }), undefined, 8), { tipo: "recusado", motivo: "valor" });
  });
});

describe("receipt after the credit", () => {
  const withBuyer = (partial: Parameters<typeof event>[0], extra: Record<string, unknown>) => {
    const raw = event(partial);
    return { ...raw, data: { object: { ...raw.data.object, ...extra } } };
  };

  it("fires once for the purchase and not again on a retried event or a second event for the session", async () => {
    const store = memoryStore();
    const receipts: CreditedPurchase[] = [];
    const hook = (purchase: CreditedPurchase) => {
      receipts.push(purchase);
    };
    const raw = withBuyer({}, { metadata: { accountId: "conta-1", locale: "pt-BR" }, customer_details: { email: "buyer@example.com" } });
    const first = await creditCheckout(store, raw, undefined, 0, hook);
    const retried = await creditCheckout(store, raw, undefined, 0, hook);
    const otherEvent = await creditCheckout(store, { ...raw, id: "evt_other" }, undefined, 0, hook);
    assert.equal(first.tipo, "creditado");
    assert.equal(retried.tipo, "ja_creditado");
    assert.equal(otherEvent.tipo, "ja_creditado");
    assert.deepEqual(receipts, [
      {
        accountId: "conta-1",
        eventId: "evt_7",
        sessionId: "cs_7",
        packId: "opengbp_credits_350",
        credits: 350,
        cents: 700,
        balance: 350,
        locale: "pt-BR",
        customerEmail: "buyer@example.com",
      },
    ]);
  });

  it("does not fire when nothing was credited", async () => {
    const store = memoryStore();
    let receipts = 0;
    const hook = () => {
      receipts += 1;
    };
    await creditCheckout(store, event({ paymentStatus: "unpaid" }), undefined, 0, hook);
    await creditCheckout(store, event({ id: "evt_x", sessionId: "cs_x", cents: 1 }), undefined, 0, hook);
    await creditCheckout(store, { type: "customer.created", id: "evt_y" }, undefined, 0, hook);
    assert.equal(receipts, 0);
    assert.equal(store.saldo("conta-1"), 0);
  });

  it("a receipt that fails does not undo the credit or fail the webhook", async () => {
    const stripe = new Stripe("sk_test_x");
    const store = memoryStore();
    const body = JSON.stringify(event({}));
    const signature = stripe.webhooks.generateTestHeaderString({ payload: body, secret: SECRET });
    const errors: unknown[][] = [];
    const original = console.error;
    console.error = (...items: unknown[]) => {
      errors.push(items);
    };
    let attempts = 0;
    const receive = () =>
      receiveWebhook({
        corpo: body,
        assinatura: signature,
        segredo: SECRET,
        verificar: (payload, header, secret) => stripe.webhooks.constructEvent(payload, header, secret),
        creditar: (e) =>
          creditCheckout(store, e, undefined, 0, async () => {
            attempts += 1;
            throw new Error("mail server down");
          }),
      });
    try {
      const first = await receive();
      const retried = await receive();
      assert.deepEqual(first, { status: 200, corpo: { creditado: true, saldo: 350 } });
      assert.deepEqual(retried, { status: 200, corpo: { creditado: false, saldo: 350, motivo: "ja_creditado" } });
    } finally {
      console.error = original;
    }
    assert.equal(attempts, 1);
    assert.equal(errors.length, 1);
    assert.equal(store.saldo("conta-1"), 350);
  });

  it("reads the language from the session when the metadata has none", async () => {
    const receipts: CreditedPurchase[] = [];
    await creditCheckout(memoryStore(), withBuyer({}, { locale: "es", customer_email: "old@example.com" }), undefined, 0, (purchase) => {
      receipts.push(purchase);
    });
    assert.equal(receipts[0].locale, "es");
    assert.equal(receipts[0].customerEmail, "old@example.com");
  });

  it("the webhook route sends the receipt and the purchase alert after answering", async () => {
    const { readFileSync } = await import("node:fs");
    const route = readFileSync(new URL("../../../app/api/stripe/webhook/route.ts", import.meta.url), "utf8");
    assert.match(route, /onCredited: \(purchase\) => \{\s+after\(\(\) => sendPurchaseReceipt\(purchase\)\);\s+after\(\(\) => sendPurchaseAlert\(purchase\)\);\s+\}/);
    const delivery = readFileSync(new URL("../receipt-delivery.ts", import.meta.url), "utf8");
    assert.match(delivery, /try \{[\s\S]+await sendEmail\([\s\S]+\} catch \(error\) \{\s+console\.error/);
  });
});
