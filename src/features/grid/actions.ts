"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { businessForAction } from "@/features/businesses/scoped-business";
import { runProfileGrid } from "@/features/grid/store";
import { pointStream } from "@/features/grid/point-stream";
import { searchLanguage, type ArrivedPoint, type GridResult } from "@/features/grid/scan";
import { requireUser } from "@/platform/auth/session";
import { addressLookup } from "@/platform/geocode/address";

import type { Center } from "@/features/grid/lattice";

export type GridActionResult = GridResult | { ok: false; codigo: "sem_perfil" | "sem_permissao" };

export type CenterLookup = { status: "found"; center: Center } | { status: "empty" | "failed" };

export async function findGridCenterAction(address: string): Promise<CenterLookup> {
  await requireUser();
  const answer = await addressLookup(String(address ?? ""));
  return answer.status === "found" ? { status: "found", center: { latitude: answer.center.latitude, longitude: answer.center.longitude } } : { status: answer.status };
}

type GridActionInput = { profileId: string; keyword: string; size: number; key: string; level?: string; pins?: ReadonlyArray<readonly [number, number]>; spacingKm?: number; center?: Center };

async function startGrid(input: GridActionInput, pointArrived?: (point: ArrivedPoint) => void): Promise<{ result: Promise<GridActionResult> }> {
  await requireUser();
  const scoped = await businessForAction(input?.profileId, "escrever").catch(() => null);
  if (!scoped) return { result: Promise.resolve({ ok: false, codigo: "sem_permissao" }) };
  const language = searchLanguage(await getLocale());
  const request = {
    palavra: String(input?.keyword ?? ""),
    tamanho: Number(input?.size),
    chave: String(input?.key ?? ""),
    idioma: language,
    level: input?.level,
    pins: input?.pins,
    spacingKm: input?.spacingKm,
    center: input?.center,
    trackingId: null,
  };
  return { result: runProfileGrid(scoped.accountId, scoped.business.id, request, pointArrived) };
}

export async function runGridAction(input: GridActionInput): Promise<GridActionResult> {
  const result = await (await startGrid(input)).result;
  if (result.ok) revalidatePath("/app/grid");
  return result;
}

export async function watchGridAction(input: GridActionInput): Promise<{ points: ReadableStream<ArrivedPoint>; result: Promise<GridActionResult> }> {
  const { points, push, end } = pointStream();
  const { result } = await startGrid(input, push);
  return { points, result: result.finally(end) };
}
