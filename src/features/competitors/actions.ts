"use server";

import { revalidatePath } from "next/cache";

import { searchAccountCompetitors } from "@/features/competitors/store";
import type { CompetitorsSearchResult } from "@/features/competitors/flow";
import { searchAccountGap } from "@/features/competitors/gap-store";
import type { GapResult } from "@/features/competitors/gap-flow";
import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export type CompetitorsActionResult =
  | { ok: true; repetida: boolean; total: number; charged: number }
  | Exclude<CompetitorsSearchResult, { ok: true }>;

export async function searchCompetitorsAction(key: string): Promise<CompetitorsActionResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const r = await searchAccountCompetitors(user.accountId, String(key));
  if (!r.ok) return r;
  revalidatePath("/app/competitors");
  return { ok: true, repetida: r.repetida, total: r.leitura.competitors.length, charged: r.charged };
}

export type GapActionResult =
  | { ok: true; repetida: boolean; total: number; charged: number }
  | Exclude<GapResult, { ok: true }>;

export async function searchGapAction(placeId: string, key: string): Promise<GapActionResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const r = await searchAccountGap(user.accountId, String(placeId), String(key));
  if (!r.ok) return r;
  revalidatePath("/app/competitors");
  return { ok: true, repetida: r.repetida, total: r.leitura.keywords.length, charged: r.charged };
}
