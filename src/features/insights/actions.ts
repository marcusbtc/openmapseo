"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";

import { refreshInsights } from "./stored-state";

export type RefreshResult = { error: GoogleErrorCode | null };

export async function refreshInsightsAction(_previous: RefreshResult | null, form: FormData): Promise<RefreshResult> {
  const { accountId, business } = await businessForAction(form.get("business"));
  if (!business.googleLocation) return { error: "nao_encontrado" };
  const error = await refreshInsights(accountId, business.googleLocation);
  revalidatePath("/app/insights");
  return { error };
}
