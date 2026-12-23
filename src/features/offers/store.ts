import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import { prisma } from "@/platform/db/prisma";

import { offersOf, removeItem, saveItem, type Input, type OfferItem, type Offers, type OfferKind } from "./model";

export type OffersReading = { ok: true; offers: Offers; existe: boolean } | { ok: false; erro: "ilegivel" };

async function savedOffers(accountId: string, profileId: string) {
  return prisma.businessOffers.findFirst({ where: { profileId, accountId }, select: { products: true, services: true } });
}

export async function giveAccountListToMain(accountId: string): Promise<boolean> {
  if (await prisma.businessOffers.count({ where: { accountId } })) return false;
  const list = await prisma.offerList.findUnique({ where: { accountId }, select: { products: true, services: true } });
  const profileId = list ? await mainBusinessId(accountId) : null;
  if (!list || !profileId) return false;
  const { products, services } = JSON.parse(JSON.stringify(list));
  await prisma.businessOffers.upsert({ where: { profileId }, create: { accountId, profileId, products, services }, update: {} });
  return true;
}

export async function readOffers(accountId: string, profileId: string | null): Promise<OffersReading> {
  let row = profileId ? await savedOffers(accountId, profileId) : null;
  if (!row && profileId && (await giveAccountListToMain(accountId))) row = await savedOffers(accountId, profileId);
  if (!row) return { ok: true, offers: { products: [], services: [] }, existe: false };
  const offers = offersOf({ products: row.products, services: row.services });
  return offers ? { ok: true, offers, existe: true } : { ok: false, erro: "ilegivel" };
}

export async function storeList(accountId: string, profileId: string, kind: OfferKind, items: OfferItem[]): Promise<void> {
  const value = JSON.parse(JSON.stringify(items)) as Array<Record<string, string | number | boolean>>;
  await prisma.businessOffers.upsert({
    where: { profileId },
    create: { accountId, profileId, [kind]: value },
    update: { [kind]: value },
  });
}

export type OfferChange = { ok: true; items: OfferItem[] } | { ok: false; erro: "ilegivel" | "nao_achado" | "cheio" };

export async function saveAccountOffer(accountId: string, profileId: string, kind: OfferKind, id: string | null, input: Input, newId: string): Promise<OfferChange> {
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  const items = saveItem(reading.offers[kind], id, input, newId);
  if (!items) return { ok: false, erro: id === null ? "cheio" : "nao_achado" };
  await storeList(accountId, profileId, kind, items);
  return { ok: true, items };
}

export async function removeAccountOffer(accountId: string, profileId: string, kind: OfferKind, id: string): Promise<OfferChange> {
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  const items = removeItem(reading.offers[kind], id);
  if (!items) return { ok: false, erro: "nao_achado" };
  await storeList(accountId, profileId, kind, items);
  return { ok: true, items };
}
