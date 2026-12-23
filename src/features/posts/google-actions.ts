"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { businessForAction } from "@/features/businesses/scoped-business";
import { primaryInScope, hasPermission } from "@/features/team/scope";
import { PHOTO_INPUT_MAX, type PhotoError } from "@/platform/google-business/post-photo";
import { uploadPostPhoto } from "@/platform/google-business/post-photo-upload";
import type { Preview, PublishResult } from "@/platform/google-business/local-posts-api";
import { preparePost, profilePhotos, publishPost, type PhotosResult } from "@/platform/google-business/posts";

type NoOwner = { ok: false; erro: "dono" | "sessao" };

async function owner(): Promise<{ accountId: string } | NoOwner> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, erro: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, erro: "dono" };
  if (!(await hasPermission("escrever")) || !(await primaryInScope())) return { ok: false, erro: "dono" };
  return { accountId: s.accountId };
}

type NoBusiness = { ok: false; erro: "nao_encontrado" };

async function ownerBusiness(profileId: unknown): Promise<{ accountId: string; location: string } | NoOwner | NoBusiness> {
  const d = await owner();
  if ("erro" in d) return d;
  try {
    const { accountId, business } = await businessForAction(profileId);
    if (accountId !== d.accountId || !business.googleLocation) return { ok: false, erro: "nao_encontrado" };
    return { accountId, location: business.googleLocation };
  } catch {
    return { ok: false, erro: "nao_encontrado" };
  }
}

export async function prepareGooglePost(profileId: unknown, target: string, input: unknown): Promise<Preview | NoOwner> {
  const d = await ownerBusiness(profileId);
  if ("erro" in d) return d;
  return preparePost(d.accountId, target, input, d.location);
}

export async function publishGooglePost(profileId: unknown, target: string, input: unknown, signature: string, confirmed: boolean): Promise<PublishResult | NoOwner> {
  const d = await ownerBusiness(profileId);
  if ("erro" in d) return d;
  const r = await publishPost(d.accountId, await getLocale(), { alvo: target, input, assinatura: signature, confirmed }, d.location);
  if (r.ok) revalidatePath("/app/posts/analyze");
  return r;
}

export async function uploadGooglePostPhoto(form: FormData): Promise<{ ok: true; url: string } | { ok: false; erro: PhotoError | "foto_base" } | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  const f = form.get("foto");
  if (!(f instanceof File)) return { ok: false, erro: "foto_tipo" };
  if (f.size > PHOTO_INPUT_MAX) return { ok: false, erro: "foto_tamanho" };
  const r = await uploadPostPhoto(new Uint8Array(await f.arrayBuffer()));
  return r.ok ? { ok: true, url: r.url } : r;
}

export async function listProfilePhotosAction(profileId: unknown): Promise<PhotosResult | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  if (typeof profileId !== "string" || !profileId) return profilePhotos(d.accountId, null);
  const scoped = await ownerBusiness(profileId);
  if ("erro" in scoped) return scoped;
  return profilePhotos(scoped.accountId, scoped.location);
}
