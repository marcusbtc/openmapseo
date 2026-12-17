"use server";

import { revalidatePath } from "next/cache";

import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { verifyAccount } from "@/features/ai-overview/store";
import type { VerifyResult } from "@/features/ai-overview/check";

export type VerifyActionResult = VerifyResult | { ok: false; codigo: "sem_perfil" };

export async function verifyAiOverviewAction(request: { buscas: string[]; motores: string[]; pais: string; chave: string; confirmedCost: number }): Promise<VerifyActionResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const searches = Array.isArray(request?.buscas) ? request.buscas.map(String) : [];
  const engines = Array.isArray(request?.motores) ? request.motores.map(String) : [];
  const result = await verifyAccount(user.accountId, {
    buscas: searches,
    motores: engines,
    pais: String(request?.pais ?? ""),
    chave: String(request?.chave ?? ""),
    confirmedCost: Number(request?.confirmedCost),
  });
  if (result.ok) revalidatePath("/app/ai-overview");
  return result;
}
