"use server";

import { revalidatePath } from "next/cache";

import { searchAccountCompetitors } from "@/features/competitors/store";
import type { CompetitorsSearchResult } from "@/features/competitors/flow";
import { searchAccountGap } from "@/features/competitors/gap-store";
import type { GapResult } from "@/features/competitors/gap-flow";
import { businessForAction } from "@/features/businesses/scoped-business";
import { requireUser } from "@/platform/auth/session";

export type CompetitorsActionResult =
  | { ok: true; repetida: boolean; total: number; charged: number }
  | Exclude<CompetitorsSearchResult, { ok: true }>;

async function pageBusiness(profileId: unknown) {
  await requireUser();
  return businessForAction(profileId, "escrever").catch(() => null);
}

export async function searchCompetitorsAction(profileId: string, key: string): Promise<CompetitorsActionResult> {
  const scoped = await pageBusiness(profileId);
  if (!scoped) return { ok: false, codigo: "sem_perfil" };
  const r = await searchAccountCompetitors(scoped.accountId, String(key), scoped.business.id);
  if (!r.ok) return r;
  revalidatePath("/app/competitors");
  return { ok: true, repetida: r.repetida, total: r.leitura.competitors.length, charged: r.charged };
}

export type GapActionResult =
  | { ok: true; repetida: boolean; total: number; charged: number }
  | Exclude<GapResult, { ok: true }>;

export async function searchGapAction(profileId: string, placeId: string, key: string): Promise<GapActionResult> {
  const scoped = await pageBusiness(profileId);
  if (!scoped) return { ok: false, codigo: "sem_perfil" };
  const r = await searchAccountGap(scoped.accountId, String(placeId), String(key), scoped.business.id);
  if (!r.ok) return r;
  revalidatePath("/app/competitors");
  return { ok: true, repetida: r.repetida, total: r.leitura.keywords.length, charged: r.charged };
}
