"use server";

import { revalidatePath } from "next/cache";

import { businessOrNoneForAction } from "@/features/businesses/scoped-business";

import { askAccountQuestions, type AskResult } from "./store";

export async function askQuestionsAction(profileId: string | null, subject: string, country: string, key: string): Promise<AskResult> {
  const owner = await businessOrNoneForAction(profileId);
  const result = await askAccountQuestions(owner.accountId, owner.profileId, { subject, country, key: String(key) });
  if (result.ok) revalidatePath("/app/questions");
  return result;
}
