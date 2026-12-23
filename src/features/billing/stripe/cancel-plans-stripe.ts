import "server-only";

import type { PlanCanceller } from "./cancel-plans";
import { stripeFromEnv } from "./offer-stripe";

const REQUEST = { timeout: 15_000, maxNetworkRetries: 2 };

export function stripePlanCanceller(): PlanCanceller | null {
  const stripe = stripeFromEnv();
  if (!stripe) return null;
  return {
    async list(customerId) {
      const rows = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 }, REQUEST).autoPagingToArray({ limit: 1000 });
      return rows.map((row) => ({ id: row.id, status: row.status }));
    },
    async cancel(subscriptionId) {
      await stripe.subscriptions.cancel(subscriptionId, {}, REQUEST);
    },
  };
}
