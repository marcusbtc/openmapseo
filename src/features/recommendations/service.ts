import "server-only";

import { chargedWork } from "@/features/gbp/charged-work";
import { creditCharge } from "@/features/gbp/credit-charge";
import { AI_DRAFT_ITEM, realAiDeps, type AiDeps } from "@/features/posts/writing/ai-drafts";
import type { WritingLanguage } from "@/features/posts/ai-writer";
import { db } from "@/platform/db/db";

import { hasReadings, readActions, readingsFingerprint, recommendationPrompt, RECOMMENDATIONS_MAX_TOKENS, storedActions, type Recommendation } from "./model";
import { readProfileReadings } from "./readings";

export type RecommendationsView = {
  actions: Recommendation[];
  language: string | null;
  builtAt: Date | null;
  upToDate: boolean;
  sameLanguage: boolean;
  hasReadings: boolean;
};

export async function storedRecommendations(accountId: string, profileId: string): Promise<{ actions: Recommendation[]; language: string; builtAt: Date } | null> {
  const row = await db.profileRecommendation.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
  if (!row) return null;
  const actions = storedActions(row.actionsJson);
  return actions.length ? { actions, language: row.language, builtAt: row.createdAt } : null;
}

export async function getRecommendations(accountId: string, profileId: string, language?: string): Promise<RecommendationsView | null> {
  const readings = await readProfileReadings(accountId, profileId);
  if (!readings) return null;
  const row = await db.profileRecommendation.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
  const actions = row ? storedActions(row.actionsJson) : [];
  return {
    actions,
    language: row?.language ?? null,
    builtAt: row?.createdAt ?? null,
    upToDate: Boolean(row && actions.length && row.readingsKey === readingsFingerprint(readings)),
    sameLanguage: !row || !language || row.language === language,
    hasReadings: hasReadings(readings),
  };
}

export type RecommendationsFailure = "no_profile" | "no_readings" | "off" | "balance" | "repeat" | "ai";

export type RecommendationsOutcome = { ok: true; actions: Recommendation[]; charged: number; cached: boolean; builtAt: Date; language: string } | { ok: false; error: RecommendationsFailure };

export async function runRecommendations(accountId: string, profileId: string, language: WritingLanguage, key: string, given?: AiDeps): Promise<RecommendationsOutcome> {
  const readings = await readProfileReadings(accountId, profileId);
  if (!readings) return { ok: false, error: "no_profile" };
  if (!hasReadings(readings)) return { ok: false, error: "no_readings" };
  const fingerprint = readingsFingerprint(readings);
  const row = await db.profileRecommendation.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
  const kept = row ? storedActions(row.actionsJson) : [];
  if (row && kept.length && row.readingsKey === fingerprint && row.language === language) return { ok: true, actions: kept, charged: 0, cached: true, builtAt: row.createdAt, language };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  return chargedWork(
    creditCharge({ accountId, item: AI_DRAFT_ITEM, reference: `recommendations:${key.slice(0, 80)}`, source: "real" }),
    ({ code }) => ({ ok: false, error: code }),
    async ({ charged }) => {
      const answer = await deps.ask(config, { ...recommendationPrompt(readings, language), maxTokens: RECOMMENDATIONS_MAX_TOKENS });
      const read = answer.ok ? readActions(answer.text) : ({ ok: false } as const);
      if (!read.ok) return { ok: false, error: "ai" };
      const data = { language, readingsKey: fingerprint, actionsJson: JSON.stringify(read.actions), credits: charged, createdAt: new Date() };
      const saved = await db.profileRecommendation.upsert({ where: { accountId_profileId: { accountId, profileId } }, create: { accountId, profileId, ...data }, update: data });
      return { ok: true, actions: read.actions, charged, cached: false, builtAt: saved.createdAt, language };
    },
  );
}
