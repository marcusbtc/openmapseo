"use server";

import { randomBytes } from "node:crypto";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { primaryInScope, hasPermission } from "@/features/team/scope";
import type { ListingPreview, ListingResult } from "@/platform/google-business/listing-api";
import {
  readServicesFromGoogle,
  prepareServicesSubmit,
  prepareListing,
  saveListing,
  type ServicesSubmitPreview,
  type ReadServicesResult,
} from "@/platform/google-business/google-listing";

type NoOwner = { ok: false; erro: "dono" | "sessao" };

async function owner(): Promise<{ accountId: string } | NoOwner> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, erro: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, erro: "dono" };
  if (!(await hasPermission("escrever")) || !(await primaryInScope())) return { ok: false, erro: "dono" };
  return { accountId: s.accountId };
}

export async function prepareGoogleListing(input: unknown): Promise<ListingPreview | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  return prepareListing(d.accountId, input);
}

export async function saveGoogleListing(input: unknown, signature: string, confirmed: boolean): Promise<ListingResult | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  const r = await saveListing(d.accountId, await getLocale(), { input, assinatura: signature, confirmed });
  if (r.ok) {
    revalidatePath("/app/profile");
    revalidatePath("/app/services");
  }
  return r;
}

export async function prepareGoogleServicesSubmit(): Promise<ServicesSubmitPreview | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  return prepareServicesSubmit(d.accountId, await getLocale());
}

export async function readGoogleServices(): Promise<ReadServicesResult | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  const r = await readServicesFromGoogle(d.accountId, await getLocale(), () => randomBytes(8).toString("hex"));
  revalidatePath("/app/services");
  return r;
}
