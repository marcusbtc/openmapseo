"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { trackAccount } from "@/features/organic-rank/store";
import type { TrackResult } from "@/features/organic-rank/track";

export type TrackActionResult = TrackResult | { ok: false; codigo: "sem_perfil" | "sem_site" };

export async function trackRankAction(request: { profileId: string; keywords: string[]; country: string; device: string; key: string; confirmedCost: number }): Promise<TrackActionResult> {
  const { accountId, business } = await businessForAction(request?.profileId);
  const keywords = Array.isArray(request?.keywords) ? request.keywords.map(String) : [];
  const result = await trackAccount(accountId, {
    profileId: business.id,
    keywords,
    country: String(request?.country ?? ""),
    device: String(request?.device ?? ""),
    key: String(request?.key ?? ""),
    confirmedCost: Number(request?.confirmedCost),
  });
  if (result.ok) revalidatePath("/app/rankings");
  return result;
}
