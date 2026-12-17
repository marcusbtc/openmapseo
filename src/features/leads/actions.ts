"use server";

import { revalidatePath } from "next/cache";

import { hasPermission } from "@/features/team/scope";
import { executeSearch, readSearch, type RespostaBusca } from "@/features/leads/run";
import type { LeadBusiness } from "@/features/leads/types";
import { requireUser } from "@/platform/auth/session";

export async function searchLeadsAction(input: unknown): Promise<RespostaBusca> {
  const user = await requireUser();
  if (!(await hasPermission("escrever"))) return { ok: false, erro: "sem_permissao" };
  const response = await executeSearch(user.accountId, input);
  if (response.ok && response.custo > 0) revalidatePath("/app/leads");
  return response;
}

export async function openSearchAction(id: unknown): Promise<LeadBusiness[] | null> {
  const user = await requireUser();
  if (typeof id !== "string" || id.length > 40) return null;
  return readSearch(user.accountId, id);
}
