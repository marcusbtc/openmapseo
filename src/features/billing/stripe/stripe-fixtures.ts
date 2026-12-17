export function stripeEvent(id: string, type: string, object: Record<string, unknown>) {
  return {
    id,
    object: "event",
    api_version: "2026-11-18.endive",
    created: 1797000000,
    livemode: false,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
    data: { object },
  };
}

export function paygSessionObject(input: { id: string; accountId: string; paymentIntent: string }) {
  return {
    id: input.id,
    object: "checkout.session",
    mode: "payment",
    payment_status: "paid",
    status: "complete",
    amount_total: 1080,
    currency: "usd",
    customer: "cus_test_reversal",
    payment_intent: input.paymentIntent,
    client_reference_id: input.accountId,
    metadata: { accountId: input.accountId, kind: "payg", amountUsd: "10", credits: "625", feeCents: "80", locale: "en" },
  };
}

export function chargeObject(input: { id: string; paymentIntent: string; amount: number; refunded: number }) {
  return {
    id: input.id,
    object: "charge",
    amount: input.amount,
    amount_captured: input.amount,
    amount_refunded: input.refunded,
    captured: true,
    currency: "usd",
    paid: true,
    payment_intent: input.paymentIntent,
    refunded: input.refunded >= input.amount,
    status: "succeeded",
  };
}

export function disputeObject(input: { id: string; charge: string; paymentIntent: string; amount: number; status: string }) {
  return {
    id: input.id,
    object: "dispute",
    amount: input.amount,
    charge: input.charge,
    currency: "usd",
    is_charge_refundable: false,
    payment_intent: input.paymentIntent,
    reason: "fraudulent",
    status: input.status,
  };
}
