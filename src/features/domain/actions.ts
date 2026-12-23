"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import type { AnalysisResult } from "@/features/domain/analyze";
import { analyzeAccountDomain } from "@/features/domain/store";
import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

async function analysisOwner(profileId: string | null): Promise<{ accountId: string; profileId?: string }> {
  if (profileId !== null) {
    const { accountId, business } = await businessForAction(profileId);
    return { accountId, profileId: business.id };
  }
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  return { accountId: user.accountId };
}

export async function analyzeDomainAction(profileId: string | null, domain: string, country: string, key: string): Promise<AnalysisResult> {
  const owner = await analysisOwner(profileId);
  const result = await analyzeAccountDomain(owner.accountId, { dominio: String(domain), pais: String(country), chave: String(key) }, owner.profileId);
  if (result.ok) revalidatePath("/app/domain");
  return result;
}
