"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { verifyAccountCitations } from "@/features/citations/store";
import type { CitationsActionResult } from "@/features/citations/check";

export type CitationsActionOutcome = CitationsActionResult | { ok: false; codigo: "sem_perfil" };

export async function verifyCitationsAction(profileId: string, key: string): Promise<CitationsActionOutcome> {
  const { accountId, business } = await businessForAction(profileId);
  const result = await verifyAccountCitations(accountId, String(key), business.id);
  if (result.ok) revalidatePath("/app/citations");
  return result;
}
