"use server";

import { getLocale } from "next-intl/server";

import { cleanKeyword } from "@/features/campaigns/keywords";
import { can, sees } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";

import { VOLUME_KEYWORDS_MAX, type Suggestion } from "./model";
import { keywordIdeas, keywordSuggestions, suggestionVolumes } from "./store";

export type SuggestionsAnswer = { ok: true; suggestions: Suggestion[] } | { ok: false; code: "no_profile" };

export type IdeasAnswer = { ok: true; ideas: Suggestion[]; charged: number } | { ok: false; code: "role" | "no_profile" | "off" | "balance" | "repeat" | "ai" };

export type VolumeAnswer =
  | { ok: true; rows: Array<{ keyword: string; volume: number | null; cpc: number | null }>; charged: number; level: "city" | "country" }
  | { ok: false; code: "role" | "no_profile" | "no_city" | "off" | "empty" | "limit" | "provider" | "local" | "repeat" | "balance" };

function keywordsOf(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.map(cleanKeyword).filter(Boolean).slice(0, VOLUME_KEYWORDS_MAX) : [];
}

const key = (raw: unknown) => (typeof raw === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(raw) ? raw : crypto.randomUUID());

export async function keywordSuggestionsAction(profileId: string): Promise<SuggestionsAnswer> {
  const scope = await currentScope();
  if (!scope || typeof profileId !== "string" || !sees(scope.profiles, profileId)) return { ok: false, code: "no_profile" };
  const view = await keywordSuggestions(scope.accountId, profileId);
  return view ? { ok: true, suggestions: view.suggestions } : { ok: false, code: "no_profile" };
}

export async function keywordIdeasAction(profileId: string, known: string[], idempotencyKey: string): Promise<IdeasAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.role, "escrever")) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.profiles, profileId)) return { ok: false, code: "no_profile" };
  const done = await keywordIdeas(scope.accountId, profileId, await getLocale(), key(idempotencyKey), keywordsOf(known));
  if (!done.ok) return { ok: false, code: done.error === "no_profile" ? "no_profile" : done.error };
  return done;
}

export async function keywordVolumeAction(profileId: string | null, keywords: string[], idempotencyKey: string): Promise<VolumeAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.role, "escrever")) return { ok: false, code: "role" };
  if (profileId !== null && (typeof profileId !== "string" || !sees(scope.profiles, profileId))) return { ok: false, code: "no_profile" };
  const done = await suggestionVolumes(scope.accountId, profileId, keywordsOf(keywords), key(idempotencyKey));
  if (!done.ok) return done;
  return { ok: true, rows: done.rows, charged: done.charged, level: done.level };
}
