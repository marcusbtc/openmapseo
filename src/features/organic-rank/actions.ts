"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { trackAccount } from "@/features/organic-rank/store";
import type { TrackResult } from "@/features/organic-rank/track";

export type TrackActionResult = TrackResult | { ok: false; codigo: "sem_perfil" | "sem_site" | "perfil_mudou" };

export async function trackRankAction(request: { perfilId: string; palavras: string[]; pais: string; dispositivo: string; chave: string; confirmedCost: number }): Promise<TrackActionResult> {
  const { accountId, business } = await businessForAction(request?.perfilId);
  const keywords = Array.isArray(request?.palavras) ? request.palavras.map(String) : [];
  const result = await trackAccount(
    accountId,
    {
      perfilId: business.id,
      palavras: keywords,
      pais: String(request?.pais ?? ""),
      dispositivo: String(request?.dispositivo ?? ""),
      chave: String(request?.chave ?? ""),
      confirmedCost: Number(request?.confirmedCost),
    },
    business.id,
  );
  if (result.ok) revalidatePath("/app/rankings");
  return result;
}
