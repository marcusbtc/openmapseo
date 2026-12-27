import "server-only";

import { randomBytes } from "node:crypto";

import { saveItem, type Input, type OfferItem } from "@/features/offers/model";
import { dropUnusedPhoto, readOffers, storeList } from "@/features/offers/store";
import { preparePostPhoto, type PhotoError } from "@/platform/google-business/post-photo";
import { removeUploadedImage, saveProductPhoto } from "@/platform/uploads";

export type PhotoChange = { kind: "keep" } | { kind: "remove" } | { kind: "file"; bytes: Uint8Array };
export type ProductChange = { ok: true; item: OfferItem } | { ok: false; error: "ilegivel" | "nao_achado" | "cheio" | PhotoError };

function withPhoto(item: OfferItem, photo: string | undefined): OfferItem {
  const { photo: _before, ...rest } = item;
  return photo ? { ...rest, photo, photos: 1 } : { ...rest, photos: 0 };
}

export async function saveProduct(accountId: string, profileId: string, id: string | null, input: Input, change: PhotoChange): Promise<ProductChange> {
  const prepared = change.kind === "file" ? await preparePostPhoto(change.bytes) : null;
  if (prepared && !prepared.ok) return prepared;
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok) return { ok: false, error: "ilegivel" };
  const savedId = id ?? randomBytes(8).toString("hex");
  const items = saveItem(reading.offers.products, id, input, savedId);
  if (!items) return { ok: false, error: id === null ? "cheio" : "nao_achado" };
  const before = reading.offers.products.find((item) => item.id === id)?.photo;
  const photo = prepared ? await saveProductPhoto(prepared.jpg) : change.kind === "remove" ? undefined : before;
  const next = change.kind === "keep" ? items : items.map((item) => (item.id === savedId ? withPhoto(item, photo) : item));
  try {
    await storeList(accountId, profileId, "products", next);
  } catch (error) {
    if (prepared) await removeUploadedImage(photo).catch(() => undefined);
    throw error;
  }
  if (before !== photo) await dropUnusedPhoto(accountId, before);
  const item = next.find((one) => one.id === savedId);
  return item ? { ok: true, item } : { ok: false, error: "nao_achado" };
}

export async function markProduct(accountId: string, profileId: string, id: string, onGoogle: boolean): Promise<ProductChange> {
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok) return { ok: false, error: "ilegivel" };
  const found = reading.offers.products.find((item) => item.id === id);
  if (!found) return { ok: false, error: "nao_achado" };
  const item = { ...found, onGoogle };
  await storeList(accountId, profileId, "products", reading.offers.products.map((one) => (one.id === id ? item : one)));
  return { ok: true, item };
}
