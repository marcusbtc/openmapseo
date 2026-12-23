"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";

import { promptLanguage } from "./model";
import { researchAccountPrompts, savePromptSet, type AccountResearchResult } from "./store";

const PATH = "/app/ai-overview/prompts";

export async function researchPromptsAction(request: { profileId: string; key: string; language: string }): Promise<AccountResearchResult> {
  const { accountId, business } = await businessForAction(request?.profileId);
  const result = await researchAccountPrompts(accountId, String(request?.key ?? ""), promptLanguage(request?.language), business.id);
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function savePromptsAction(profileId: string, prompts: string[]): Promise<{ ok: true; count: number } | { ok: false; code: "no_profile" }> {
  const { accountId, business } = await businessForAction(profileId);
  const saved = await savePromptSet(accountId, business.id, Array.isArray(prompts) ? prompts.map(String) : []);
  revalidatePath(PATH);
  return { ok: true, count: saved.prompts.length };
}
