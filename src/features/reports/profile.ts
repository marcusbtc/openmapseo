import "server-only";

import { profilesFilter } from "@/features/team/scope";
import { prisma } from "@/platform/db/prisma";

export type ProfileSummary = { id: string; name: string; city: string | null; site: string | null; phone: string | null };

const ORDER = [{ favorite: "desc" as const }, { updatedAt: "desc" as const }];
const FIELDS = { id: true, name: true, city: true, site: true, phone: true } as const;

export async function primaryProfile(accountId: string | null | undefined): Promise<ProfileSummary | null> {
  if (!accountId) return null;
  return prisma.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: ORDER, select: FIELDS });
}

export async function accountProfiles(accountId: string | null | undefined): Promise<ProfileSummary[]> {
  if (!accountId) return [];
  return prisma.googleProfile.findMany({ where: { accountId, active: true, ...(await profilesFilter()) }, orderBy: ORDER, select: FIELDS, take: 50 });
}
