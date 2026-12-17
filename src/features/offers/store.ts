import "server-only";

import { prisma } from "@/platform/db/prisma";

import { offersOf, removeItem, saveItem, type Input, type OfferItem, type Offers, type OfferKind } from "./model";

export type OffersReading = { ok: true; offers: Offers; existe: boolean } | { ok: false; erro: "ilegivel" };

export async function readOffers(accountId: string): Promise<OffersReading> {
  const row = await prisma.offerList.findUnique({ where: { accountId }, select: { products: true, services: true } });
  if (!row) return { ok: true, offers: { products: [], services: [] }, existe: false };
  const offers = offersOf({ products: row.products, services: row.services });
  return offers ? { ok: true, offers, existe: true } : { ok: false, erro: "ilegivel" };
}

export async function storeList(accountId: string, kind: OfferKind, items: OfferItem[]): Promise<void> {
  const value = JSON.parse(JSON.stringify(items)) as Array<Record<string, string | number | boolean>>;
  await prisma.offerList.upsert({
    where: { accountId },
    create: { accountId, [kind]: value },
    update: { [kind]: value },
  });
}

export type OfferChange = { ok: true; items: OfferItem[] } | { ok: false; erro: "ilegivel" | "nao_achado" | "cheio" };

export async function saveAccountOffer(accountId: string, kind: OfferKind, id: string | null, input: Input, newId: string): Promise<OfferChange> {
  const reading = await readOffers(accountId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  const items = saveItem(reading.offers[kind], id, input, newId);
  if (!items) return { ok: false, erro: id === null ? "cheio" : "nao_achado" };
  await storeList(accountId, kind, items);
  return { ok: true, items };
}

export async function removeAccountOffer(accountId: string, kind: OfferKind, id: string): Promise<OfferChange> {
  const reading = await readOffers(accountId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  const items = removeItem(reading.offers[kind], id);
  if (!items) return { ok: false, erro: "nao_achado" };
  await storeList(accountId, kind, items);
  return { ok: true, items };
}
