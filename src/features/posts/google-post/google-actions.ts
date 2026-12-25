"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { businessForAction } from "@/features/businesses/scoped-business";
import { googleOwner, type NoOwner } from "@/features/posts/owner";
import { PHOTO_INPUT_MAX, type PhotoError } from "@/platform/google-business/post-photo";
import { uploadPostPhoto } from "@/platform/google-business/post-photo-upload";
import type { Preview, PublishResult } from "@/platform/google-business/local-posts-api";
import { preparePost, profilePhotos, publishPost, type PhotosResult } from "@/platform/google-business/posts";

type NoBusiness = { ok: false; error: "nao_encontrado" };

async function ownerBusiness(profileId: unknown): Promise<{ accountId: string; location: string } | NoOwner | NoBusiness> {
  const d = await googleOwner();
  if ("error" in d) return d;
  try {
    const { accountId, business } = await businessForAction(profileId);
    if (accountId !== d.accountId || !business.googleLocation) return { ok: false, error: "nao_encontrado" };
    return { accountId, location: business.googleLocation };
  } catch {
    return { ok: false, error: "nao_encontrado" };
  }
}

export async function prepareGooglePost(profileId: unknown, target: string, input: unknown): Promise<Preview | NoOwner> {
  const d = await ownerBusiness(profileId);
  if ("error" in d) return d;
  return preparePost(d.accountId, target, input, d.location);
}

export async function publishGooglePost(profileId: unknown, target: string, input: unknown, signature: string, confirmed: boolean): Promise<PublishResult | NoOwner> {
  const d = await ownerBusiness(profileId);
  if ("error" in d) return d;
  const r = await publishPost(d.accountId, await getLocale(), { alvo: target, input, assinatura: signature, confirmed }, d.location);
  if (r.ok) revalidatePath("/app/posts/analyze");
  return r;
}

export async function uploadGooglePostPhoto(form: FormData): Promise<{ ok: true; url: string } | { ok: false; error: PhotoError | "foto_base" } | NoOwner> {
  const d = await googleOwner();
  if ("error" in d) return d;
  const f = form.get("foto");
  if (!(f instanceof File)) return { ok: false, error: "foto_tipo" };
  if (f.size > PHOTO_INPUT_MAX) return { ok: false, error: "foto_tamanho" };
  const r = await uploadPostPhoto(new Uint8Array(await f.arrayBuffer()));
  return r.ok ? { ok: true, url: r.url } : r;
}

export async function listProfilePhotosAction(profileId: unknown): Promise<PhotosResult | NoOwner> {
  const d = await ownerBusiness(profileId);
  if ("error" in d) return d;
  return profilePhotos(d.accountId, d.location);
}
