"use server";

import { revalidatePath } from "next/cache";

import { requirePermission, requirePrimaryClient } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

import { promptLanguage } from "./model";
import { researchAccountPrompts, savePromptSet, type AccountResearchResult } from "./store";

const PATH = "/app/ai-overview/prompts";

export async function researchPromptsAction(request: { key: string; language: string }): Promise<AccountResearchResult> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const result = await researchAccountPrompts(user.accountId, String(request?.key ?? ""), promptLanguage(request?.language));
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function savePromptsAction(prompts: string[]): Promise<{ ok: true; count: number } | { ok: false; code: "no_profile" }> {
  const user = await requireUser();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const profile = await db.googleProfile.findFirst({ where: { accountId: user.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true } });
  if (!profile) return { ok: false, code: "no_profile" };
  const saved = await savePromptSet(user.accountId, profile.id, Array.isArray(prompts) ? prompts.map(String) : []);
  revalidatePath(PATH);
  return { ok: true, count: saved.prompts.length };
}
