"use server";

import { revalidatePath } from "next/cache";

import type { AnalysisResult } from "@/features/domain/analyze";
import { analyzeAccountDomain } from "@/features/domain/store";
import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export async function analyzeDomainAction(domain: string, country: string, key: string): Promise<AnalysisResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const result = await analyzeAccountDomain(user.accountId, { dominio: String(domain), pais: String(country), chave: String(key) });
  if (result.ok) revalidatePath("/app/domain");
  return result;
}
