"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { runAccountGrid } from "@/features/grid/store";
import { searchLanguage, type GridResult } from "@/features/grid/scan";
import { requireUser } from "@/platform/auth/session";
import { addressLookup } from "@/platform/geocode/address";

import type { Center } from "@/features/grid/lattice";

export type GridActionResult = GridResult | { ok: false; codigo: "sem_perfil" };

export type CenterLookup = { status: "found"; center: Center } | { status: "empty" | "failed" };

export async function findGridCenterAction(address: string): Promise<CenterLookup> {
  await requireUser();
  const answer = await addressLookup(String(address ?? ""));
  return answer.status === "found" ? { status: "found", center: { latitude: answer.center.latitude, longitude: answer.center.longitude } } : { status: answer.status };
}

export async function runGridAction(input: { palavra: string; tamanho: number; chave: string; level?: string; pins?: ReadonlyArray<readonly [number, number]>; spacingKm?: number; center?: Center }): Promise<GridActionResult> {
  const user = await requireUser();
  const language = searchLanguage(await getLocale());
  const result = await runAccountGrid(user.accountId, {
    palavra: String(input?.palavra ?? ""),
    tamanho: Number(input?.tamanho),
    chave: String(input?.chave ?? ""),
    idioma: language,
    level: input?.level,
    pins: input?.pins,
    spacingKm: input?.spacingKm,
    center: input?.center,
  });
  if (result.ok) revalidatePath("/app/grid");
  return result;
}
