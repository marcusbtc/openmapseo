"use server";

import { revalidatePath } from "next/cache";

import { readAccountProfile } from "@/features/health/store";
import type { ReadingResult } from "@/features/health/reading";
import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export type ReadingActionResult = ReadingResult | { ok: false; codigo: "sem_perfil" };

export async function readHealthAction(key: string): Promise<ReadingActionResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const result = await readAccountProfile(user.accountId, String(key));
  if (result.ok) revalidatePath("/app/health");
  return result;
}
