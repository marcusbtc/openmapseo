"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { verifyAccount } from "@/features/ai-overview/store";
import type { VerifyResult } from "@/features/ai-overview/check";

export type VerifyActionResult = VerifyResult | { ok: false; codigo: "sem_perfil" };

export async function verifyAiOverviewAction(request: { profileId: string; searches: string[]; engines: string[]; country: string; key: string; confirmedCost: number }): Promise<VerifyActionResult> {
  const { accountId, business } = await businessForAction(request?.profileId);
  const searches = Array.isArray(request?.searches) ? request.searches.map(String) : [];
  const engines = Array.isArray(request?.engines) ? request.engines.map(String) : [];
  const result = await verifyAccount(
    accountId,
    {
      buscas: searches,
      motores: engines,
      pais: String(request?.country ?? ""),
      chave: String(request?.key ?? ""),
      confirmedCost: Number(request?.confirmedCost),
    },
    business.id,
  );
  if (result.ok) revalidatePath("/app/ai-overview");
  return result;
}
