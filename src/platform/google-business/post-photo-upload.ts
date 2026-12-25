import "server-only";

import { publicUrl } from "@/platform/config";
import { savePostPhoto } from "@/platform/uploads";

import { PHOTO_INPUT_MAX, preparePostPhoto, type PhotoError } from "./post-photo";

export type PostPhotoUpload = { ok: true; url: string; width: number; height: number } | { ok: false; error: PhotoError | "foto_base" };

export async function publicPhotoBase(): Promise<string | null> {
  const base = (process.env.OAUTH_BASE_URL?.trim() || (await publicUrl())).replace(/\/+$/, "");
  return base.startsWith("https://") ? base : null;
}

export async function uploadPostPhoto(bytes: Uint8Array, prefix: "photo" | "ai" = "photo"): Promise<PostPhotoUpload> {
  if (bytes.length > PHOTO_INPUT_MAX) return { ok: false, error: "foto_tamanho" };
  const base = await publicPhotoBase();
  if (!base) return { ok: false, error: "foto_base" };
  const r = await preparePostPhoto(bytes);
  if (!r.ok) return r;
  return { ok: true, url: base + (await savePostPhoto(r.jpg, prefix)), width: r.width, height: r.height };
}
