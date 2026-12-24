import "server-only";

import { readProfileBrand } from "@/features/profile-brand/store";
import type { ReferenceImage } from "@/platform/ai/image";
import { bytesType, PHOTO_INPUT_MAX } from "@/platform/google-business/post-photo";
import { readUploadedImage } from "@/platform/uploads";

import { IMAGE_REFERENCES_MAX, isGooglePhoto, uploadedPhotoPath } from "./image-recipes";

const FETCH_TIMEOUT_MS = 10_000;

async function googlePhoto(url: string, fetcher: typeof fetch): Promise<ReferenceImage | null> {
  if (!isGooglePhoto(url)) return null;
  try {
    const response = await fetcher(url, { redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!response.ok || Number(response.headers.get("content-length") ?? 0) > PHOTO_INPUT_MAX) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    const mimeType = bytes.length <= PHOTO_INPUT_MAX ? bytesType(bytes) : null;
    return mimeType ? { mimeType, bytes } : null;
  } catch {
    return null;
  }
}

export async function brandReferences(accountId: string, profileId: string | null): Promise<string[]> {
  return profileId ? ((await readProfileBrand(accountId, profileId))?.references ?? []) : [];
}

export async function referenceImages(accountId: string, profileId: string | null, chosen: readonly string[] | null, fetcher: typeof fetch = fetch): Promise<ReferenceImage[]> {
  const saved = await brandReferences(accountId, profileId);
  const urls = (chosen ?? saved).slice(0, IMAGE_REFERENCES_MAX);
  const images = await Promise.all(
    urls.map((url) => {
      if (saved.includes(url)) return readUploadedImage(url);
      const path = uploadedPhotoPath(url);
      return path ? readUploadedImage(path) : googlePhoto(url, fetcher);
    }),
  );
  return images.filter((image) => image !== null);
}

export async function brandLogo(accountId: string, profileId: string | null): Promise<Uint8Array | null> {
  const brand = profileId ? await readProfileBrand(accountId, profileId) : null;
  return brand?.logoUrl ? ((await readUploadedImage(brand.logoUrl))?.bytes ?? null) : null;
}
