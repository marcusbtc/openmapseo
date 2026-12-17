import type { MonthlyPlan } from "@/features/billing/offer";

export type PlanMeta = { app: "openmapseo"; kind: "subscription"; plan: string; credits: string };

export function planMetadata(plan: MonthlyPlan): PlanMeta {
  return { app: "openmapseo", kind: "subscription", plan: plan.id, credits: String(plan.credits) };
}

export type RemotePlanPrice = { id: string; productId: string; usdCents: number; monthly: boolean; metadata: Record<string, string> };

export type PlanPricesClient = {
  findByLookup(lookup: string): Promise<RemotePlanPrice | null>;
  createProduct(plan: MonthlyPlan, metadata: PlanMeta): Promise<{ id: string }>;
  createPrice(request: { productId: string; plan: MonthlyPlan; metadata: PlanMeta; transferLookup: boolean }): Promise<void>;
  updateMetadata(price: RemotePlanPrice, metadata: PlanMeta): Promise<void>;
  archivePrice(id: string): Promise<void>;
};

function sameMeta(remote: Record<string, string>, wanted: PlanMeta): boolean {
  return remote.app === wanted.app && remote.kind === wanted.kind && remote.plan === wanted.plan && remote.credits === wanted.credits;
}

export async function syncPlans(client: PlanPricesClient, plans: readonly MonthlyPlan[]): Promise<{ created: number; replaced: number; existing: number }> {
  const summary = { created: 0, replaced: 0, existing: 0 };
  for (const plan of plans) {
    const metadata = planMetadata(plan);
    const remote = await client.findByLookup(plan.id);
    if (!remote) {
      const product = await client.createProduct(plan, metadata);
      await client.createPrice({ productId: product.id, plan, metadata, transferLookup: false });
      summary.created += 1;
      continue;
    }
    const credits = remote.metadata.credits;
    if (remote.usdCents !== plan.usdCents || !remote.monthly || (credits && credits !== metadata.credits)) {
      await client.createPrice({ productId: remote.productId, plan, metadata, transferLookup: true });
      await client.archivePrice(remote.id);
      summary.replaced += 1;
      continue;
    }
    if (!sameMeta(remote.metadata, metadata)) await client.updateMetadata(remote, metadata);
    summary.existing += 1;
  }
  return summary;
}

type RawPrice = { id: string; active: boolean; lookup_key: string | null; unit_amount: number | null; recurring: { interval: string } | null; metadata: Record<string, string> | null; product: string | { id: string } };

export type StripePlans = {
  products: {
    create(params: { name: string; metadata: PlanMeta }): Promise<{ id: string }>;
    update(id: string, params: { metadata: PlanMeta }): Promise<unknown>;
  };
  prices: {
    list(params: { lookup_keys: string[]; active: boolean; limit: number }): Promise<{ data: RawPrice[] }>;
    create(params: { product: string; currency: "usd"; unit_amount: number; recurring: { interval: "month" }; lookup_key: string; transfer_lookup_key?: boolean; metadata: PlanMeta }): Promise<unknown>;
    update(id: string, params: { active?: boolean; metadata?: PlanMeta }): Promise<unknown>;
  };
};

export function stripePlansClient(stripe: StripePlans): PlanPricesClient {
  return {
    async findByLookup(lookup) {
      const list = await stripe.prices.list({ lookup_keys: [lookup], active: true, limit: 10 });
      const price = list.data.find((item) => item.lookup_key === lookup && item.active);
      if (!price) return null;
      return {
        id: price.id,
        productId: typeof price.product === "string" ? price.product : price.product.id,
        usdCents: price.unit_amount ?? 0,
        monthly: price.recurring?.interval === "month",
        metadata: price.metadata ?? {},
      };
    },
    async createProduct(plan, metadata) {
      return stripe.products.create({ name: `Open Map SEO: ${Number(plan.credits).toLocaleString("en-US")} credits per month`, metadata });
    },
    async createPrice(request) {
      await stripe.prices.create({
        product: request.productId,
        currency: "usd",
        unit_amount: request.plan.usdCents,
        recurring: { interval: "month" },
        lookup_key: request.plan.id,
        ...(request.transferLookup ? { transfer_lookup_key: true } : {}),
        metadata: request.metadata,
      });
    },
    async updateMetadata(price, metadata) {
      await stripe.products.update(price.productId, { metadata });
      await stripe.prices.update(price.id, { metadata });
    },
    async archivePrice(id) {
      await stripe.prices.update(id, { active: false });
    },
  };
}
