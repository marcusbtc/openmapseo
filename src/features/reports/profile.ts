import "server-only";

import { MAIN_FIRST } from "@/features/businesses/main-id";
import { profilesFilter } from "@/features/team/scope";
import { prisma } from "@/platform/db/prisma";

export type ProfileSummary = { id: string; name: string; city: string | null; site: string | null; phone: string | null };

const FIELDS = { id: true, name: true, city: true, site: true, phone: true } as const;

export async function primaryProfile(accountId: string | null | undefined): Promise<ProfileSummary | null> {
  if (!accountId) return null;
  return prisma.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: MAIN_FIRST, select: FIELDS });
}

export async function businessSummary(accountId: string, profileId: string | null): Promise<ProfileSummary | null> {
  if (!profileId) return null;
  return prisma.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: FIELDS });
}

export async function accountProfiles(accountId: string | null | undefined): Promise<ProfileSummary[]> {
  if (!accountId) return [];
  return prisma.googleProfile.findMany({ where: { accountId, active: true, ...(await profilesFilter()) }, orderBy: MAIN_FIRST, select: FIELDS, take: 50 });
}
