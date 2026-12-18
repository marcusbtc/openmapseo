"use server";

import { revalidatePath } from "next/cache";

import { writingLanguageOf } from "@/features/posts/ai-writer";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { currentLanguage } from "@/platform/i18n/server";

import { runRecommendations, type RecommendationsFailure } from "./service";

export type RecommendationsAnswer = { ok: true; charged: number; cached: boolean } | { ok: false; code: RecommendationsFailure | "role" | "key" };

export async function runRecommendationsAction(profileId: string, key: string): Promise<RecommendationsAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.papel, "escrever")) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.perfis, profileId)) return { ok: false, code: "no_profile" };
  if (typeof key !== "string" || !/^[\w-]{8,80}$/.test(key)) return { ok: false, code: "key" };
  const done = await runRecommendations(scope.accountId, profileId, writingLanguageOf(await currentLanguage()), key);
  if (!done.ok) return { ok: false, code: done.error };
  revalidatePath("/app/health");
  return { ok: true, charged: done.charged, cached: done.cached };
}
