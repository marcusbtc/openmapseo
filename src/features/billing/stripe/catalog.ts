import { APPROVED_PACKS } from "@/features/gbp/prices";

export type StripePack = {
  id: string;
  usdCents: number;
  credits: number;
};

import { classifyStripeKey, stripeMode, type StripeMode } from "./key";

type ParsedMeta = { app: string; pack: string; credits: string };

type RemotePrice = {
  id: string;
  productId: string;
  lookupKey: string;
  usdCents: number;
  active: boolean;
  metadata: ParsedMeta;
  productMetadata: ParsedMeta;
};

export type PackMeta = { app: "opengbp"; pack: string; credits: string };

export function packMetadata(pack: StripePack): PackMeta {
  return { app: "opengbp", pack: pack.id.slice("opengbp_".length), credits: String(pack.credits) };
}

type PriceRequest = {
  productId: string;
  lookupKey: string;
  usdCents: number;
  metadata: PackMeta;
  transferLookup: boolean;
};

export type PricesClient = {
  searchByLookup(lookup: string): Promise<RemotePrice | null>;
  createProduct(pack: StripePack): Promise<{ id: string }>;
  updateMetadata(productId: string, priceId: string, metadata: PackMeta): Promise<void>;
  createPrice(request: PriceRequest): Promise<RemotePrice>;
  archivePrice(id: string): Promise<void>;
};

export type SyncResult = { codigo: number; linha: string };

function metaEqual(a: ParsedMeta, b: PackMeta): boolean {
  return a.app === b.app && a.pack === b.pack && a.credits === b.credits;
}

export async function syncPacks(client: PricesClient, packs: readonly StripePack[]): Promise<{ createdItems: number; existingItems: number }> {
  let createdItems = 0;
  let existingItems = 0;
  for (const pack of packs) {
    const metadata = packMetadata(pack);
    const remote = await client.searchByLookup(pack.id);
    if (!remote) {
      const product = await client.createProduct(pack);
      await client.createPrice({
        productId: product.id,
        lookupKey: pack.id,
        usdCents: pack.usdCents,
        metadata,
        transferLookup: false,
      });
      createdItems += 1;
      continue;
    }
    const equal = remote.usdCents === pack.usdCents && metaEqual(remote.metadata, metadata) && metaEqual(remote.productMetadata, metadata);
    if (equal) {
      existingItems += 1;
      continue;
    }
    if (!metaEqual(remote.metadata, metadata) || !metaEqual(remote.productMetadata, metadata)) {
      await client.updateMetadata(remote.productId, remote.id, metadata);
    }
    if (remote.usdCents !== pack.usdCents) {
      await client.createPrice({
        productId: remote.productId,
        lookupKey: pack.id,
        usdCents: pack.usdCents,
        metadata,
        transferLookup: true,
      });
      await client.archivePrice(remote.id);
    }
  }
  return { createdItems, existingItems };
}

export async function runSync(value: string | undefined, client: PricesClient, mode: StripeMode = stripeMode()): Promise<SyncResult> {
  const className = classifyStripeKey(value, mode);
  if (className.tipo === "ausente") return { codigo: 0, linha: "STRIPE_SECRET_KEY vazia. Nenhum produto foi criado." };
  if (className.tipo === "recusada" && className.motivo === "live") return { codigo: 1, linha: "sk_live_ recusada: para usar a chave live, defina STRIPE_MODE=live. Nenhum produto foi criado." };
  if (className.tipo === "recusada" && className.motivo === "teste") return { codigo: 1, linha: "STRIPE_MODE=live pede uma chave sk_live_. Nenhum produto foi criado." };
  if (className.tipo !== "pronta") return { codigo: 1, linha: `A chave precisa começar com ${mode === "live" ? "sk_live_ ou rk_live_" : "sk_test_ ou rk_test_"}. Nenhum produto foi criado.` };
  const summary = await syncPacks(client, APPROVED_PACKS);
  return { codigo: 0, linha: `Catálogo conferido (modo ${className.modo}). Criados ${summary.createdItems}. Já existiam ${summary.existingItems}.` };
}

type RawPrice = {
  id: string;
  active: boolean;
  lookup_key: string | null;
  unit_amount: number | null;
  metadata: Record<string, string> | null;
  product: string | { id: string; metadata?: Record<string, string> | null };
};

export type StripeCatalogo = {
  products: {
    create(params: { name: string; metadata: PackMeta }): Promise<{ id: string }>;
    update(id: string, params: { metadata: PackMeta }): Promise<unknown>;
  };
  prices: {
    list(params: { lookup_keys: string[]; limit: number; expand: string[] }): Promise<{ data: RawPrice[] }>;
    create(params: {
      product: string;
      currency: "usd";
      unit_amount: number;
      lookup_key: string;
      transfer_lookup_key?: boolean;
      metadata: PackMeta;
    }): Promise<RawPrice>;
    update(id: string, params: { active?: boolean; metadata?: PackMeta }): Promise<unknown>;
  };
};

function remoteMeta(meta: Record<string, string> | null | undefined): ParsedMeta {
  return {
    app: meta?.app ?? "",
    pack: meta?.pack ?? "",
    credits: meta?.credits ?? "",
  };
}

function toRemote(price: RawPrice, lookup: string): RemotePrice {
  const product = typeof price.product === "string" ? { id: price.product, metadata: {} } : price.product;
  return {
    id: price.id,
    productId: product.id,
    lookupKey: price.lookup_key ?? lookup,
    usdCents: price.unit_amount ?? 0,
    active: price.active,
    metadata: remoteMeta(price.metadata),
    productMetadata: remoteMeta(product.metadata),
  };
}

export function stripeClient(stripe: StripeCatalogo): PricesClient {
  return {
    async searchByLookup(lookup) {
      const list = await stripe.prices.list({ lookup_keys: [lookup], limit: 10, expand: ["data.product"] });
      const price = list.data.find((p) => p.lookup_key === lookup && p.active) ?? null;
      return price ? toRemote(price, lookup) : null;
    },
    async createProduct(pack) {
      const product = await stripe.products.create({
        name: `Open Map SEO: ${Number(pack.credits).toLocaleString("en-US")} credits`,
        metadata: packMetadata(pack),
      });
      return { id: product.id };
    },
    async updateMetadata(productId, priceId, metadata) {
      await stripe.products.update(productId, { metadata });
      await stripe.prices.update(priceId, { metadata });
    },
    async createPrice(request) {
      const created = await stripe.prices.create({
        product: request.productId,
        currency: "usd",
        unit_amount: request.usdCents,
        lookup_key: request.lookupKey,
        ...(request.transferLookup ? { transfer_lookup_key: true } : {}),
        metadata: request.metadata,
      });
      return toRemote(created, request.lookupKey);
    },
    async archivePrice(id) {
      await stripe.prices.update(id, { active: false });
    },
  };
}
