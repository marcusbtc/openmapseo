import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import { lockAccount } from "@/platform/db/lock-account";
import { prisma } from "@/platform/db/prisma";
import { removeUploadedImage } from "@/platform/uploads";

import { offersOf, removeItem, saveItem, type Input, type OfferItem, type Offers, type OfferKind } from "./model";

type Tx = Pick<typeof prisma, "businessOffers" | "offerList">;

export type OffersReading = { ok: true; offers: Offers; exists: boolean } | { ok: false; error: "ilegivel" };

async function savedOffers(accountId: string, profileId: string) {
  return prisma.businessOffers.findFirst({ where: { profileId, accountId }, select: { products: true, services: true } });
}

export async function keepOffers(tx: Tx, accountId: string, profileId: string, lists: { products: unknown; services: unknown }): Promise<void> {
  const { products, services } = JSON.parse(JSON.stringify(lists));
  await tx.businessOffers.upsert({ where: { profileId }, create: { accountId, profileId, products, services }, update: { accountId } });
}

export async function giveAccountList(tx: Tx, accountId: string, owner: () => Promise<string | null>): Promise<void> {
  if (await tx.businessOffers.count({ where: { accountId } })) return;
  const list = await tx.offerList.findUnique({ where: { accountId }, select: { products: true, services: true } });
  const profileId = list ? await owner() : null;
  if (list && profileId) await keepOffers(tx, accountId, profileId, list);
}

export async function giveAccountListToMain(accountId: string): Promise<void> {
  await giveAccountList(prisma, accountId, () => mainBusinessId(accountId));
}

export async function copyOffers(accountId: string, from: string, to: string): Promise<void> {
  const reading = await readOffers(accountId, from);
  if (!reading.ok || !reading.exists) return;
  await keepOffers(prisma, accountId, to, reading.offers);
}

export async function readOffers(accountId: string, profileId: string | null): Promise<OffersReading> {
  let row = profileId ? await savedOffers(accountId, profileId) : null;
  if (!row && profileId) {
    await giveAccountListToMain(accountId);
    row = await savedOffers(accountId, profileId);
  }
  if (!row) return { ok: true, offers: { products: [], services: [] }, exists: false };
  const offers = offersOf({ products: row.products, services: row.services });
  return offers ? { ok: true, offers, exists: true } : { ok: false, error: "ilegivel" };
}

type ListChange = { ok: true; before: OfferItem[]; items: OfferItem[] } | { ok: false; error: "ilegivel" | "recusado" };

export async function changeList(accountId: string, profileId: string, kind: OfferKind, change: (items: OfferItem[]) => OfferItem[] | null): Promise<ListChange> {
  const handedOver = await readOffers(accountId, profileId);
  if (!handedOver.ok) return handedOver;
  return prisma.$transaction(async (tx): Promise<ListChange> => {
    await lockAccount(tx, accountId);
    const row = await tx.businessOffers.findFirst({ where: { profileId, accountId }, select: { products: true, services: true } });
    const offers = row ? offersOf(row) : { products: [], services: [] };
    if (!offers) return { ok: false, error: "ilegivel" };
    const before = offers[kind];
    const items = change(before);
    if (!items) return { ok: false, error: "recusado" };
    const value = JSON.parse(JSON.stringify(items)) as Array<Record<string, string | number | boolean>>;
    await tx.businessOffers.upsert({ where: { profileId }, create: { accountId, profileId, [kind]: value }, update: { [kind]: value } });
    return { ok: true, before, items };
  });
}

export type OfferChange = { ok: true; items: OfferItem[] } | { ok: false; error: "ilegivel" | "nao_achado" | "cheio" };

export async function saveAccountOffer(accountId: string, profileId: string, kind: OfferKind, id: string | null, input: Input, newId: string): Promise<OfferChange> {
  const saved = await changeList(accountId, profileId, kind, (items) => saveItem(items, id, input, newId));
  if (saved.ok) return { ok: true, items: saved.items };
  return { ok: false, error: saved.error === "ilegivel" ? "ilegivel" : id === null ? "cheio" : "nao_achado" };
}

export async function dropUnusedPhoto(accountId: string, photo: string | undefined): Promise<void> {
  if (!photo) return;
  const lists = await prisma.businessOffers.findMany({ where: { accountId }, select: { products: true } });
  if (lists.some((list) => JSON.stringify(list.products).includes(photo))) return;
  await removeUploadedImage(photo).catch(() => undefined);
}

export async function removeAccountOffer(accountId: string, profileId: string, kind: OfferKind, id: string): Promise<OfferChange> {
  const removed = await changeList(accountId, profileId, kind, (items) => removeItem(items, id));
  if (!removed.ok) return { ok: false, error: removed.error === "ilegivel" ? "ilegivel" : "nao_achado" };
  await dropUnusedPhoto(accountId, removed.before.find((item) => item.id === id)?.photo);
  return { ok: true, items: removed.items };
}
