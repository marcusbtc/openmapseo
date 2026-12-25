"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { businessForAction } from "@/features/businesses/scoped-business";
import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { TranslatableError } from "@/platform/i18n/error";
import type { ListingPreview } from "@/platform/google-business/listing-api";
import {
  readServicesFromGoogle,
  prepareServicesSubmit,
  prepareListing,
  saveListing,
  type ListingBusiness,
  type ListingResult,
  type ServicesSubmitPreview,
  type ReadServicesResult,
} from "@/features/profile/google-listing";

type NoOwner = { ok: false; error: "dono" | "sessao" | "fora" };

export type PreviewBusiness = { id: string; name: string; local: string };

async function owner(profileId: unknown): Promise<{ accountId: string; business: ListingBusiness } | NoOwner> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, error: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, error: "dono" };
  try {
    const found = await businessForAction(profileId, "escrever");
    if (found.accountId !== s.accountId) return { ok: false, error: "fora" };
    return { accountId: found.accountId, business: found.business };
  } catch (e) {
    if (e instanceof TranslatableError && e.chave === "clienteFora") return { ok: false, error: "fora" };
    if (e instanceof TranslatableError && e.chave === "semConta") return { ok: false, error: "sessao" };
    return { ok: false, error: "dono" };
  }
}

function previewBusiness(business: ListingBusiness, local: string): PreviewBusiness {
  return { id: business.id, name: business.name, local };
}

type Bound<T> = T extends { ok: true } ? T & { business: PreviewBusiness } : T;

export async function prepareGoogleListing(profileId: string, input: unknown): Promise<Bound<ListingPreview> | { ok: false; error: "sem_vinculo" } | NoOwner> {
  const d = await owner(profileId);
  if ("error" in d) return d;
  const r = prepareListing(d.accountId, d.business, input);
  if (!r.ok) return r;
  if (!d.business.googleLocation) return { ok: false, error: "sem_vinculo" };
  return { ...r, business: previewBusiness(d.business, d.business.googleLocation) };
}

export async function saveGoogleListing(profileId: string, local: string, input: unknown, signature: string, confirmed: boolean): Promise<ListingResult | NoOwner> {
  const d = await owner(profileId);
  if ("error" in d) return d;
  const r = await saveListing(d.accountId, d.business, await getLocale(), { input, signature: signature, confirmed, local });
  if (r.ok) {
    revalidatePath("/app/profile");
    revalidatePath("/app/services");
  }
  return r;
}

export async function prepareGoogleServicesSubmit(profileId: string): Promise<Bound<ServicesSubmitPreview> | NoOwner> {
  const d = await owner(profileId);
  if ("error" in d) return d;
  const r = await prepareServicesSubmit(d.accountId, d.business, await getLocale());
  return r.ok ? { ...r, business: previewBusiness(d.business, r.local) } : r;
}

export async function readGoogleServices(profileId: string): Promise<ReadServicesResult | NoOwner> {
  const d = await owner(profileId);
  if ("error" in d) return d;
  const r = await readServicesFromGoogle(d.accountId, d.business, await getLocale(), () => randomBytes(8).toString("hex"));
  revalidatePath("/app/services");
  return r;
}
