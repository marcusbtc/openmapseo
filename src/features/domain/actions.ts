"use server";

import { revalidatePath } from "next/cache";

import { mainBusinessId } from "@/features/businesses/main-id";
import { businessForAction } from "@/features/businesses/scoped-business";
import type { AnalysisResult } from "@/features/domain/analyze";
import { analyzeAccountDomain } from "@/features/domain/store";
import { requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { TranslatableError } from "@/platform/i18n/error";

async function analysisOwner(profileId: string | null): Promise<{ accountId: string; profileId: string | null }> {
  if (profileId !== null) {
    const { accountId, business } = await businessForAction(profileId);
    return { accountId, profileId: business.id };
  }
  const user = await requireUser();
  await requirePermission("escrever");
  if (await mainBusinessId(user.accountId)) throw new TranslatableError("servidor.acesso", "clienteFora");
  return { accountId: user.accountId, profileId: null };
}

export async function analyzeDomainAction(profileId: string | null, domain: string, country: string, key: string): Promise<AnalysisResult> {
  const owner = await analysisOwner(profileId);
  const result = await analyzeAccountDomain(owner.accountId, { dominio: String(domain), pais: String(country), chave: String(key) }, owner.profileId);
  if (result.ok) revalidatePath("/app/domain");
  return result;
}
