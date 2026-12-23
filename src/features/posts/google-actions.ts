"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";
import { canViewProfile, primaryInScope, hasPermission } from "@/features/team/scope";
import { PHOTO_INPUT_MAX, type PhotoError } from "@/platform/google-business/post-photo";
import { uploadPostPhoto } from "@/platform/google-business/post-photo-upload";
import type { Preview, PublishResult } from "@/platform/google-business/local-posts-api";
import { preparePost, profileLocation, profilePhotos, publishPost, type PhotosResult } from "@/platform/google-business/posts";

type NoOwner = { ok: false; erro: "dono" | "sessao" };

async function owner(): Promise<{ accountId: string } | NoOwner> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, erro: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, erro: "dono" };
  if (!(await hasPermission("escrever")) || !(await primaryInScope())) return { ok: false, erro: "dono" };
  return { accountId: s.accountId };
}

export async function prepareGooglePost(target: string, input: unknown): Promise<Preview | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  return preparePost(d.accountId, target, input);
}

export async function publishGooglePost(target: string, input: unknown, signature: string, confirmed: boolean): Promise<PublishResult | NoOwner> {
  const d = await owner();
  if ("erro" in d) return d;
  const r = await publishPost(d.accountId, await getLocale(), { alvo: target, input, assinatura: signature, confirmed });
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
  if (typeof profileId === "string" && profileId && !(await canViewProfile(profileId))) return { ok: false, erro: "dono" };
  const location = typeof profileId === "string" && profileId ? await profileLocation(d.accountId, profileId) : null;
  return profilePhotos(d.accountId, location);
}
