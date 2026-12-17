"use server";

import { revalidatePath } from "next/cache";

import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { trackAccount } from "@/features/organic-rank/store";
import type { TrackResult } from "@/features/organic-rank/track";
import { requireUser } from "@/platform/auth/session";

export type TrackActionResult = TrackResult | { ok: false; codigo: "sem_perfil" | "sem_site" | "perfil_mudou" };

export async function trackRankAction(request: { perfilId: string; palavras: string[]; pais: string; dispositivo: string; chave: string; confirmedCost: number }): Promise<TrackActionResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const keywords = Array.isArray(request?.palavras) ? request.palavras.map(String) : [];
  const result = await trackAccount(user.accountId, {
    perfilId: String(request?.perfilId ?? ""),
    palavras: keywords,
    pais: String(request?.pais ?? ""),
    dispositivo: String(request?.dispositivo ?? ""),
    chave: String(request?.chave ?? ""),
    confirmedCost: Number(request?.confirmedCost),
  });
  if (result.ok) revalidatePath("/app/rankings");
  return result;
}
