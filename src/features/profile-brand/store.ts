import "server-only";

import type { ProfileBrand as Row } from "@/generated/prisma/client";
import { db } from "@/platform/db/db";

import { readReferences, showsOnReports, type ProfileBrand } from "./model";

function brandOf(row: Row): ProfileBrand {
  return { logoUrl: row.logoUrl, color: row.color, accent: row.accent, imageStyle: row.imageStyle, references: readReferences(row.referencesJson), onReports: row.onReports };
}

export async function readProfileBrand(accountId: string, profileId: string): Promise<ProfileBrand | null> {
  const row = await db.profileBrand.findFirst({ where: { profileId, accountId } });
  return row ? brandOf(row) : null;
}

export async function reportProfileBrand(accountId: string, profileId: string): Promise<{ name: string; logoUrl: string | null; color: string | null } | null> {
  const row = await db.profileBrand.findFirst({ where: { profileId, accountId }, include: { profile: { select: { name: true } } } });
  return row && showsOnReports(row) ? { name: row.profile.name, logoUrl: row.logoUrl, color: row.color } : null;
}

export type BrandedProfile = { id: string; name: string; city: string | null; brand: ProfileBrand | null };

export async function listProfileBrands(accountId: string): Promise<BrandedProfile[]> {
  const rows = await db.googleProfile.findMany({ where: { accountId, active: true }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, city: true, brand: true } });
  return rows.map(({ brand, ...profile }) => ({ ...profile, brand: brand ? brandOf(brand) : null }));
}
