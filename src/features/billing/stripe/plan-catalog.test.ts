import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MONTHLY_PLANS, type MonthlyPlan } from "@/features/billing/offer";
import { credits } from "@/features/gbp/money";

import { planMetadata, syncPlans, type PlanPricesClient, type RemotePlanPrice } from "./plan-catalog";

function fakeClient() {
  const prices = new Map<string, RemotePlanPrice>();
  const calls: string[] = [];
  let next = 0;
  const client: PlanPricesClient = {
    async findByLookup(lookup) {
      return prices.get(lookup) ?? null;
    },
    async createProduct(plan) {
      calls.push(`product:${plan.id}`);
      return { id: `prod_${plan.id}` };
    },
    async createPrice(request) {
      calls.push(`price:${request.plan.id}:${request.plan.usdCents}:${request.transferLookup}`);
      prices.set(request.plan.id, { id: `price_${++next}`, productId: request.productId, usdCents: request.plan.usdCents, monthly: true, metadata: { ...request.metadata } });
    },
    async updateMetadata(price, metadata) {
      calls.push(`meta:${price.id}`);
      price.metadata = { ...metadata };
    },
    async archivePrice(id) {
      calls.push(`archive:${id}`);
    },
  };
  return { client, calls };
}

describe("monthly plan catalog in Stripe", () => {
  it("creates a monthly price per plan under its lookup key once", async () => {
    const { client, calls } = fakeClient();
    assert.deepEqual(await syncPlans(client, MONTHLY_PLANS), { created: 3, replaced: 0, existing: 0 });
    assert.deepEqual(await syncPlans(client, MONTHLY_PLANS), { created: 0, replaced: 0, existing: 3 });
    assert.equal(calls.filter((call) => call.startsWith("product:")).length, 3);
    assert.deepEqual(planMetadata(MONTHLY_PLANS[0]), { app: "openmapseo", kind: "subscription", plan: "omseo_sub_1250_monthly", credits: "1250" });
  });

  it("moves the lookup key to a new price when the owner changes the price and keeps the old one for current subscribers", async () => {
    const { client, calls } = fakeClient();
    await syncPlans(client, MONTHLY_PLANS);
    const changed: MonthlyPlan[] = [{ ...MONTHLY_PLANS[0], usdCents: 2500, credits: credits(1250) }];
    assert.deepEqual(await syncPlans(client, changed), { created: 0, replaced: 1, existing: 0 });
    assert.ok(calls.includes("price:omseo_sub_1250_monthly:2500:true"));
    assert.ok(calls.includes("archive:price_1"));
  });
});
