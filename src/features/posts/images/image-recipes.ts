export const IMAGE_RECIPES = ["auto", "work", "place", "product", "offer", "photo"] as const;

export type ImageRecipe = (typeof IMAGE_RECIPES)[number];

export const PHOTO_RECIPE: ImageRecipe = "photo";
export const IMAGE_REFERENCES_MAX = 4;
export const IMAGE_SUBJECT_MAX = 500;

const UPLOADED_PHOTO = /^(?:https:\/\/[^/]+)?(\/api\/uploads\/posts\/(?:photo|ai)-[0-9a-f-]{36}\.jpg)$/;
const GOOGLE_PHOTO_HOST = /^lh\d+\.googleusercontent\.com$/;

export function isImageRecipe(value: unknown): value is ImageRecipe {
  return typeof value === "string" && (IMAGE_RECIPES as readonly string[]).includes(value);
}

export function uploadedPhotoPath(url: string): string | null {
  return UPLOADED_PHOTO.exec(url)?.[1] ?? null;
}

export function isGooglePhoto(url: string): boolean {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port } = new URL(url);
  return protocol === "https:" && !port && GOOGLE_PHOTO_HOST.test(hostname);
}

export function isRealPhoto(url: string): boolean {
  return (uploadedPhotoPath(url)?.includes("/photo-") ?? false) || isGooglePhoto(url);
}
