import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import { sees } from "@/platform/auth/roles";
import type { Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

export async function listedBusinesses({ accountId, perfis: profiles }: Pick<Scope, "accountId" | "perfis">, businessId: string): Promise<string[]> {
  if ((await mainBusinessId(accountId)) !== businessId) return [businessId];
  const outOfUse = await db.googleProfile.findMany({ where: { accountId, active: false }, select: { id: true } });
  return [businessId, ...outOfUse.map((business) => business.id).filter((id) => sees(profiles, id))];
}

export async function campaignBusiness(accountId: string, campaignId: string): Promise<string | null> {
  const campaign = await db.gridCampaign.findFirst({ where: { id: campaignId, accountId }, select: { profileId: true } });
  if (!campaign) return null;
  const business = await db.googleProfile.findFirst({ where: { id: campaign.profileId, accountId }, select: { active: true } });
  if (!business) return null;
  return business.active ? campaign.profileId : mainBusinessId(accountId);
}
