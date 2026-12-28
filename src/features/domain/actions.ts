"use server";

import { revalidatePath } from "next/cache";

import { businessOrNoneForAction } from "@/features/businesses/scoped-business";
import type { AnalysisResult } from "@/features/domain/analyze";
import { analyzeAccountDomain } from "@/features/domain/store";

export async function analyzeDomainAction(profileId: string | null, domain: string, country: string, key: string): Promise<AnalysisResult> {
  const owner = await businessOrNoneForAction(profileId);
  const result = await analyzeAccountDomain(owner.accountId, { domain: String(domain), country: String(country), key: String(key) }, owner.profileId);
  if (result.ok) revalidatePath("/app/domain");
  return result;
}
