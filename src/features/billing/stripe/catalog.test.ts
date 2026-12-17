import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { APPROVED_PACKS } from "@/features/gbp/prices";

import { type PricesClient, type StripeCatalogo, stripeClient, packMetadata, runSync, syncPacks } from "./catalog";

type StoredPrice = {
  id: string;
  active: boolean;
  lookup_key: string;
  unit_amount: number;
  metadata: { app: "opengbp"; pack: string; credits: string };
  product: { id: string; metadata: { app: "opengbp"; pack: string; credits: string } };
};

function fakeStripe(ready = false) {
  const products: { id: string; metadata: { app: "opengbp"; pack: string; credits: string } }[] = [];
  const prices: StoredPrice[] = [];
  const createdItems: unknown[] = [];
  const updated: unknown[] = [];
  let seq = 0;
  if (ready) {
    for (const pack of APPROVED_PACKS) {
      const metadata = packMetadata(pack);
      const product = { id: `prod_${pack.id}`, metadata };
      products.push(product);
      prices.push({
        id: `price_${pack.id}`,
        active: true,
        lookup_key: pack.id,
        unit_amount: pack.usdCents,
        metadata,
        product,
      });
    }
  }
  const stripe: StripeCatalogo = {
    products: {
      async create(params) {
        createdItems.push(params);
        const product = { id: `prod_${++seq}`, metadata: params.metadata };
        products.push(product);
        return { id: product.id };
      },
      async update(id, params) {
        updated.push({ id, params });
        const product = products.find((p) => p.id === id);
        if (product) product.metadata = params.metadata;
        for (const price of prices) {
          if (price.product.id === id) price.product = { ...price.product, metadata: params.metadata };
        }
      },
    },
    prices: {
      async list(params) {
        return { data: prices.filter((p) => params.lookup_keys.includes(p.lookup_key)) };
      },
      async create(params) {
        assert.equal("tax_behavior" in params, false);
        createdItems.push(params);
        const product = products.find((p) => p.id === params.product);
        const price: StoredPrice = {
          id: `price_${++seq}`,
          active: true,
          lookup_key: params.lookup_key,
          unit_amount: params.unit_amount,
          metadata: params.metadata,
          product: { id: params.product, metadata: product?.metadata ?? params.metadata },
        };
        prices.push(price);
        return price;
      },
      async update(id, params) {
        updated.push({ id, params });
        const price = prices.find((p) => p.id === id);
        if (!price) return;
        if (params.active === false) price.active = false;
        if (params.metadata) price.metadata = params.metadata;
      },
    },
  };
  return { stripe, prices, createdItems, updated };
}

describe("Stripe catalog", () => {
  it("does not call the client without a key or with sk_live_", async () => {
    let calls = 0;
    const client: PricesClient = {
      async searchByLookup() {
        calls += 1;
        return null;
      },
      async createProduct() {
        calls += 1;
        return { id: "prod" };
      },
      async updateMetadata() {
        calls += 1;
      },
      async createPrice() {
        calls += 1;
        throw new Error("nao");
      },
      async archivePrice() {
        calls += 1;
      },
    };
    const empty = await runSync(undefined, client);
    const live = await runSync("sk_live_abc", client);
    assert.equal(empty.codigo, 0);
    assert.equal(live.codigo, 1);
    assert.equal(calls, 0);
  });

  it("recognizes the four existing prices and does not create another one", async () => {
    const fake = fakeStripe(true);
    const client = stripeClient(fake.stripe);
    const summary = await syncPacks(client, APPROVED_PACKS);
    assert.equal(summary.existingItems, 4);
    assert.equal(summary.createdItems, 0);
    assert.equal(fake.createdItems.length, 0);
    assert.equal(fake.updated.length, 0);
    assert.deepEqual(
      fake.prices.filter((p) => p.active).map((p) => p.lookup_key),
      APPROVED_PACKS.map((p) => p.id),
    );
  });

  it("creates with lookup key and metadata and the second run does not create again", async () => {
    const fake = fakeStripe(false);
    const client = stripeClient(fake.stripe);
    await syncPacks(client, APPROVED_PACKS);
    const after = fake.createdItems.length;
    await syncPacks(client, APPROVED_PACKS);
    const price = fake.prices.find((p) => p.lookup_key === "opengbp_credits_350" && p.active);
    assert.ok(price);
    assert.equal(price.unit_amount, 700);
    assert.deepEqual(price.metadata, { app: "opengbp", pack: "credits_350", credits: "350" });
    assert.equal(fake.createdItems.length, after);
    assert.equal(fake.prices.filter((p) => p.active).length, 4);
  });

  it("swaps the price when the amount changed, without tax_behavior", async () => {
    const fake = fakeStripe(false);
    const client = stripeClient(fake.stripe);
    const pack = APPROVED_PACKS[0];
    await syncPacks(client, [pack]);
    const legacy = fake.prices[0].id;
    await syncPacks(client, [{ ...pack, usdCents: 701 }]);
    const activeItems = fake.prices.filter((p) => p.active);
    assert.equal(activeItems.length, 1);
    assert.equal(activeItems[0].unit_amount, 701);
    assert.notEqual(activeItems[0].id, legacy);
    assert.equal(fake.prices.find((p) => p.id === legacy)?.active, false);
    const newItem = fake.createdItems.at(-1) as { transfer_lookup_key?: boolean };
    assert.equal(newItem.transfer_lookup_key, true);
    assert.equal("tax_behavior" in newItem, false);
  });
});
