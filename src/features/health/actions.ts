"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { readProfileById } from "@/features/health/store";
import type { ReadingResult } from "@/features/health/reading";

export type ReadingActionResult = ReadingResult | { ok: false; codigo: "sem_perfil" };

export async function readHealthAction(profileId: string, key: string): Promise<ReadingActionResult> {
  const { accountId, business } = await businessForAction(profileId);
  const result = await readProfileById(accountId, business.id, String(key));
  if (result.ok) revalidatePath("/app/health");
  return result;
}
