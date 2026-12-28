import "server-only";

import { randomBytes } from "node:crypto";

import { saveItem, type Input, type OfferItem } from "@/features/offers/model";
import { changeList, dropUnusedPhoto } from "@/features/offers/store";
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
  const savedId = id ?? randomBytes(8).toString("hex");
  const uploaded = prepared ? await saveProductPhoto(prepared.jpg) : undefined;
  const dropUpload = async () => void (await removeUploadedImage(uploaded).catch(() => undefined));
  const saved = await changeList(accountId, profileId, "products", (current) => {
    const items = saveItem(current, id, input, savedId);
    return change.kind === "keep" ? items : (items?.map((item) => (item.id === savedId ? withPhoto(item, uploaded) : item)) ?? null);
  }).catch(async (error: unknown) => {
    await dropUpload();
    throw error;
  });
  if (!saved.ok) {
    await dropUpload();
    return { ok: false, error: saved.error === "ilegivel" ? "ilegivel" : id === null ? "cheio" : "nao_achado" };
  }
  const before = saved.before.find((item) => item.id === id)?.photo;
  const item = saved.items.find((one) => one.id === savedId);
  if (before !== item?.photo) await dropUnusedPhoto(accountId, before);
  return item ? { ok: true, item } : { ok: false, error: "nao_achado" };
}

export async function markProduct(accountId: string, profileId: string, id: string, onGoogle: boolean): Promise<ProductChange> {
  const marked = await changeList(accountId, profileId, "products", (items) => (items.some((item) => item.id === id) ? items.map((item) => (item.id === id ? { ...item, onGoogle } : item)) : null));
  if (!marked.ok) return { ok: false, error: marked.error === "ilegivel" ? "ilegivel" : "nao_achado" };
  const item = marked.items.find((one) => one.id === id);
  return item ? { ok: true, item } : { ok: false, error: "nao_achado" };
}
