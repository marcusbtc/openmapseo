import "server-only";

import type Stripe from "stripe";

import type { PlanCanceller, RemoteCheckout } from "./cancel-plans";
import { stripeFromEnv } from "./offer-stripe";

const REQUEST = { timeout: 15_000, maxNetworkRetries: 2 };

export function planCanceller(stripe: Stripe): PlanCanceller {
  return {
    async list(customerId) {
      const rows = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 }, REQUEST).autoPagingToArray({ limit: 1000 });
      return rows.map((row) => ({ id: row.id, status: row.status }));
    },
    async cancel(subscriptionId) {
      await stripe.subscriptions.cancel(subscriptionId, {}, REQUEST);
    },
    async openCheckouts() {
      const rows: RemoteCheckout[] = [];
      for await (const session of stripe.checkout.sessions.list({ status: "open", limit: 100 }, REQUEST)) {
        rows.push({ id: session.id, accountId: session.metadata?.accountId || session.client_reference_id || "" });
      }
      return rows;
    },
    async expireCheckout(sessionId) {
      await stripe.checkout.sessions.expire(sessionId, {}, REQUEST);
    },
    async checkout(sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId, {}, REQUEST);
      return { status: session.status ?? "", customerId: typeof session.customer === "string" ? session.customer : (session.customer?.id ?? null) };
    },
  };
}

export function stripePlanCanceller(): PlanCanceller | null {
  const stripe = stripeFromEnv();
  return stripe ? planCanceller(stripe) : null;
}
