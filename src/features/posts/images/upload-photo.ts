import { uploadGooglePostPhoto } from "../google-post/google-actions";
import { PHOTO_ORIGINAL_MAX, PHOTO_TYPES, shrinkPhoto } from "./photo-shrink";

export type UploadedPhoto = { ok: true; url: string } | { ok: false; code: string };

export async function uploadPhoto(picked: File): Promise<UploadedPhoto> {
  if (!PHOTO_TYPES.includes(picked.type)) return { ok: false, code: "foto_tipo" };
  if (picked.size > PHOTO_ORIGINAL_MAX) return { ok: false, code: "foto_tamanho" };
  try {
    const form = new FormData();
    form.set("foto", new File([await shrinkPhoto(picked)], "foto.jpg", { type: "image/jpeg" }));
    const result = await uploadGooglePostPhoto(form);
    return result.ok ? { ok: true, url: result.url } : { ok: false, code: result.error };
  } catch (error) {
    return { ok: false, code: error instanceof Error && error.message.startsWith("foto_") ? error.message : "foto_falhou" };
  }
}
