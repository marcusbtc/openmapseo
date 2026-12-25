"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import type { OfferError } from "@/features/offers/actions";
import { readInput } from "@/features/offers/model";
import type { PhotoError } from "@/platform/google-business/post-photo";
import { TranslatableError } from "@/platform/i18n/error";

import { markProduct, saveProduct, type PhotoChange, type ProductChange } from "./store";

export type ProductError = OfferError | PhotoError;
export type ProductResult = { ok: true } | { ok: false; error: ProductError };

async function photoChange(form: FormData): Promise<PhotoChange> {
  const file = form.get("photo");
  if (file instanceof File && file.size > 0) return { kind: "file", bytes: new Uint8Array(await file.arrayBuffer()) };
  return form.get("removePhoto") === "on" ? { kind: "remove" } : { kind: "keep" };
}

async function changeProducts(profileId: unknown, change: (accountId: string, profileId: string) => Promise<ProductChange>): Promise<ProductResult> {
  try {
    const { accountId, business } = await businessForAction(profileId);
    const changed = await change(accountId, business.id);
    if (!changed.ok) return changed;
    revalidatePath("/app/products");
    return { ok: true };
  } catch (error) {
    if (error instanceof TranslatableError && error.ns === "servidor.acesso") return { ok: false, error: error.chave === "plano" ? "plano" : "acesso" };
    return { ok: false, error: "falhou" };
  }
}

export async function saveProductAction(profileId: unknown, id: unknown, form: unknown): Promise<ProductResult> {
  if (!(form instanceof FormData) || (id !== null && typeof id !== "string")) return { ok: false, error: "falhou" };
  const read = readInput({ name: form.get("name"), description: form.get("description"), price: form.get("price") });
  if (!read.ok) return read;
  return changeProducts(profileId, async (accountId, business) => saveProduct(accountId, business, id, read.input, await photoChange(form)));
}

export async function markProductAction(profileId: unknown, id: unknown, onGoogle: unknown): Promise<ProductResult> {
  if (typeof id !== "string" || typeof onGoogle !== "boolean") return { ok: false, error: "falhou" };
  return changeProducts(profileId, (accountId, business) => markProduct(accountId, business, id, onGoogle));
}
