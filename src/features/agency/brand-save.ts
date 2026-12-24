import "server-only";

import { removeUploadedImage, saveImageBuffer, saveUploadedImage } from "@/platform/uploads";
import { TranslatableError } from "@/platform/i18n/error";

import { readSavedBrand, storeBrand } from "./brand";
import { validateBrand, type BrandError, type BrandInput, type SavedBrand } from "./brand-model";

export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
const LOGO_MAX_WIDTH = 800;

export type LogoChange = { kind: "keep" } | { kind: "remove" } | { kind: "file"; file: File } | { kind: "bytes"; bytes: Buffer } | { kind: "url"; url: string };

export type BrandSave = { ok: true; brand: SavedBrand } | { ok: false; campo: BrandError } | { ok: false; logo: TranslatableError | Error };

export async function storedLogo(change: LogoChange, current: string | null): Promise<string | null> {
  switch (change.kind) {
    case "keep":
      return current;
    case "remove":
      return null;
    case "url":
      return change.url;
    case "file":
      return saveUploadedImage(change.file, "marca", "logo", { maxWidth: LOGO_MAX_WIDTH });
    case "bytes":
      if (change.bytes.length > LOGO_MAX_BYTES) throw new TranslatableError("servidor.uploads", "grande");
      return saveImageBuffer(change.bytes, "marca", "logo", { maxWidth: LOGO_MAX_WIDTH });
  }
}

export async function saveBrand(accountId: string, input: BrandInput, logo: LogoChange): Promise<BrandSave> {
  const v = validateBrand(input);
  if (!v.ok) return v;
  const current = await readSavedBrand(accountId);
  let logoUrl: string | null;
  try {
    logoUrl = await storedLogo(logo, current?.logoUrl ?? null);
  } catch (e) {
    return { ok: false, logo: e instanceof Error ? e : new Error("logo") };
  }
  const brand = { ...v.dados, logoUrl };
  await storeBrand(accountId, brand);
  if (current?.logoUrl && current.logoUrl !== logoUrl) await removeUploadedImage(current.logoUrl).catch(() => undefined);
  return { ok: true, brand };
}
