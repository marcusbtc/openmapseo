"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { TranslatableError } from "@/platform/i18n/error";
import { removeAccountOffer, saveAccountOffer } from "@/features/offers/store";
import { isOfferKind, readInput, type InputError } from "@/features/offers/model";

export type OfferError = InputError | "acesso" | "plano" | "ilegivel" | "nao_achado" | "cheio" | "falhou";
export type OfferResult = { ok: true } | { ok: false; error: OfferError };

const ROUTE = { products: "/app/products", services: "/app/services" } as const;

function accountError(error: unknown): OfferError {
  if (error instanceof TranslatableError && error.ns === "servidor.acesso") {
    if (error.chave === "plano") return "plano";
    return "acesso";
  }
  return "falhou";
}

export async function saveOffer(profileId: unknown, kind: unknown, id: unknown, raw: unknown): Promise<OfferResult> {
  if (!isOfferKind(kind) || (id !== null && typeof id !== "string")) return { ok: false, error: "falhou" };
  const r = readInput(raw);
  if (!r.ok) return r;
  try {
    const { accountId, business } = await businessForAction(profileId);
    const saved = await saveAccountOffer(accountId, business.id, kind, id, r.input, randomBytes(8).toString("hex"));
    if (!saved.ok) return saved;
    revalidatePath(ROUTE[kind]);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: accountError(error) };
  }
}

export async function removeOffer(profileId: unknown, kind: unknown, id: unknown): Promise<OfferResult> {
  if (!isOfferKind(kind) || typeof id !== "string") return { ok: false, error: "falhou" };
  try {
    const { accountId, business } = await businessForAction(profileId);
    const removed = await removeAccountOffer(accountId, business.id, kind, id);
    if (!removed.ok) return removed;
    revalidatePath(ROUTE[kind]);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: accountError(error) };
  }
}
