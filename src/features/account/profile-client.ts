export const MAX_PROFILE_PHOTO_SIZE = 5 * 1024 * 1024;
const ALLOWED_PROFILE_PHOTO_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const PROFILE_PHOTO_UPLOAD_URL = "/api/profile/photo";
export const PROFILE_PHOTO_FILENAME_HEADER = "x-app-filename";
export const PROFILE_PHOTO_MIME_HEADER = "x-app-mime";

export type ProfilePhotoValidation =
  | { ok: true; mimeType: string }
  | { ok: false; codigo: ProfilePhotoError };

type ProfilePhotoError = "vazia" | "tipo" | "tamanho";

const EXT_MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function resolveProfilePhotoMime(
  file: { type?: string; name?: string },
): string | null {
  const raw = (file.type ?? "").trim().toLowerCase();
  if (ALLOWED_PROFILE_PHOTO_TYPES.has(raw)) {
    return raw;
  }

  const name = file.name ?? "";
  const ext = name.includes(".")
    ? name.slice(name.lastIndexOf(".") + 1).toLowerCase()
    : "";
  const fromExt = EXT_MIME[ext];
  return fromExt && ALLOWED_PROFILE_PHOTO_TYPES.has(fromExt) ? fromExt : null;
}

export function validateProfilePhotoFile(file: {
  type?: string;
  name?: string;
  size: number;
}): ProfilePhotoValidation {
  if (!file || file.size <= 0) {
    return { ok: false, codigo: "vazia" };
  }

  const mimeType = resolveProfilePhotoMime(file);
  if (!mimeType) {
    return { ok: false, codigo: "tipo" };
  }

  if (file.size > MAX_PROFILE_PHOTO_SIZE) {
    return { ok: false, codigo: "tamanho" };
  }

  return { ok: true, mimeType };
}
