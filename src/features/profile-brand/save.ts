import "server-only";

import { storedLogo, type LogoChange } from "@/features/agency/brand-save";
import { db } from "@/platform/db/db";
import { TranslatableError } from "@/platform/i18n/error";
import { removeUploadedImage, saveImageBuffer } from "@/platform/uploads";

import { EMPTY_PROFILE_BRAND, readReferences, REFERENCES_MAX, validateProfileBrand, type ProfileBrand, type ProfileBrandError, type ProfileBrandInput } from "./model";
import { readProfileBrand } from "./store";

const REFERENCE_MAX_WIDTH = 1600;
const REFERENCE_MAX_BYTES = 5 * 1024 * 1024;
const WRITE_TRIES = 5;

export type ProfileBrandSave = { ok: true; brand: ProfileBrand } | { ok: false; field: ProfileBrandError } | { ok: false; image: Error };

const asError = (value: unknown) => (value instanceof Error ? value : new Error("image"));

export async function saveProfileBrand(accountId: string, profileId: string, input: ProfileBrandInput, logo: LogoChange): Promise<ProfileBrandSave> {
  const before = await readProfileBrand(accountId, profileId);
  const checked = validateProfileBrand(input, before ?? undefined);
  if (!checked.ok) return checked;
  let logoUrl: string | null;
  try {
    logoUrl = await storedLogo(logo, before?.logoUrl ?? null);
  } catch (error) {
    return { ok: false, image: asError(error) };
  }
  const row = { ...checked.fields, logoUrl };
  await db.profileBrand.upsert({ where: { profileId }, create: { profileId, accountId, ...row }, update: row });
  if (before?.logoUrl && before.logoUrl !== logoUrl) await removeUploadedImage(before.logoUrl).catch(() => undefined);
  return { ok: true, brand: { ...(before ?? EMPTY_PROFILE_BRAND), ...row } };
}

export type ReferenceChange = { ok: true; references: string[] } | { ok: false; reason: "full" | "busy" } | { ok: false; image: Error };

async function changeReferences(accountId: string, profileId: string, change: (current: string[]) => string[] | null): Promise<ReferenceChange> {
  await db.profileBrand.upsert({ where: { profileId }, create: { profileId, accountId }, update: {} });
  for (let attempt = 0; attempt < WRITE_TRIES; attempt += 1) {
    const { referencesJson } = await db.profileBrand.findFirstOrThrow({ where: { profileId, accountId }, select: { referencesJson: true } });
    const references = change(readReferences(referencesJson));
    if (!references) return { ok: false, reason: "full" };
    const written = await db.profileBrand.updateMany({ where: { profileId, accountId, referencesJson }, data: { referencesJson: JSON.stringify(references) } });
    if (written.count === 1) return { ok: true, references };
  }
  return { ok: false, reason: "busy" };
}

export async function addReference(accountId: string, profileId: string, bytes: Buffer): Promise<ReferenceChange> {
  if (((await readProfileBrand(accountId, profileId))?.references.length ?? 0) >= REFERENCES_MAX) return { ok: false, reason: "full" };
  let url: string;
  try {
    if (bytes.length > REFERENCE_MAX_BYTES) throw new TranslatableError("servidor.uploads", "grande");
    url = await saveImageBuffer(bytes, "profile-brand", "reference", { maxWidth: REFERENCE_MAX_WIDTH });
  } catch (error) {
    return { ok: false, image: asError(error) };
  }
  const result = await changeReferences(accountId, profileId, (current) => (current.length >= REFERENCES_MAX ? null : [...current, url]));
  if (!result.ok) await removeUploadedImage(url).catch(() => undefined);
  return result;
}

export async function removeReference(accountId: string, profileId: string, url: string): Promise<ReferenceChange> {
  let held = false;
  const result = await changeReferences(accountId, profileId, (current) => {
    held = current.includes(url);
    return current.filter((item) => item !== url);
  });
  if (result.ok && held) await removeUploadedImage(url).catch(() => undefined);
  return result;
}
