"use server";

import { revalidatePath } from "next/cache";

import { verifyAccountCitations } from "@/features/citations/store";
import type { CitationsActionResult } from "@/features/citations/check";
import { requirePrimaryClient, requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export type CitationsActionOutcome = CitationsActionResult | { ok: false; codigo: "sem_perfil" };

export async function verifyCitationsAction(key: string): Promise<CitationsActionOutcome> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const result = await verifyAccountCitations(user.accountId, String(key));
  if (result.ok) revalidatePath("/app/citations");
  return result;
}
