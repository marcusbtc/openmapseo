import "server-only";

import { refundAiCredits } from "@/features/ai-overview/credit-store";
import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { readOffers } from "@/features/offers/store";
import { textAi } from "@/platform/ai/saved";
import { askAi } from "@/platform/ai/text";
import { db } from "@/platform/db/db";

import { cleanPrompts, PROMPT_ITEM, type PromptLanguage } from "./model";
import { researchPrompts, type ResearchDeps, type ResearchResult } from "./research";

export type PromptSet = { prompts: string[]; source: "ai" | "manual" | null; updatedAt: Date | null };

const KEYWORD_LIMIT = 20;

function strings(json: string): string[] {
  try {
    const raw: unknown = JSON.parse(json);
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export async function promptResearchOn(): Promise<boolean> {
  return (await textAi()) !== null;
}

export async function readPromptSet(accountId: string, profileId: string): Promise<PromptSet> {
  const row = await db.aiPromptSet.findFirst({ where: { accountId, profileId } });
  if (!row) return { prompts: [], source: null, updatedAt: null };
  return { prompts: cleanPrompts(strings(row.promptsJson)), source: row.source === "ai" ? "ai" : "manual", updatedAt: row.updatedAt };
}

export async function savePromptSet(accountId: string, profileId: string, prompts: readonly unknown[], source: "ai" | "manual" = "manual"): Promise<PromptSet> {
  const clean = cleanPrompts(prompts);
  const row = await db.aiPromptSet.upsert({
    where: { accountId_profileId: { accountId, profileId } },
    update: { promptsJson: JSON.stringify(clean), source },
    create: { accountId, profileId, promptsJson: JSON.stringify(clean), source },
  });
  return { prompts: clean, source, updatedAt: row.updatedAt };
}

async function facts(accountId: string, profileId: string) {
  const [profile, offers, grids, campaigns, checks] = await Promise.all([
    db.googleProfile.findFirst({ where: { accountId, id: profileId }, select: { name: true, category: true, categoriesJson: true, city: true } }),
    readOffers(accountId, profileId).catch(() => null),
    db.gridReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: 30, select: { keyword: true } }),
    db.gridCampaign.findMany({ where: { accountId, profileId }, select: { keywordsJson: true } }),
    db.aiOverviewCheck.findMany({ where: { accountId, profileId }, orderBy: { doneAt: "desc" }, take: 30, select: { query: true } }),
  ]);
  const categories = [...new Set([profile?.category, ...strings(profile?.categoriesJson ?? "[]")].filter((c): c is string => Boolean(c?.trim())))].slice(0, 6);
  const services = offers?.ok ? [...offers.offers.services, ...offers.offers.products].map((s) => s.name) : [];
  const keywords = cleanPrompts([...grids.map((g) => g.keyword), ...campaigns.flatMap((c) => strings(c.keywordsJson)), ...checks.map((c) => c.query)]).slice(0, KEYWORD_LIMIT);
  return { name: profile?.name ?? "", categories, services: [...new Set(services)].slice(0, 12), city: profile?.city ?? null, keywords };
}

async function liveDeps(): Promise<ResearchDeps> {
  return {
    config: await textAi(),
    ask: (config, request) => askAi(config, request),
    facts,
    async charge(accountId, reference) {
      const spent = await spendCredits(accountId, PROMPT_ITEM, 1, reference, { source: "real" });
      if (!spent.ok) return { ok: false, code: "balance" };
      if (spent.charged === 0 && quote(PROMPT_ITEM) > 0) return { ok: false, code: "repeat" };
      return { ok: true, charged: spent.charged };
    },
    refund: (accountId, credits, reference) => refundAiCredits(accountId, credits, `reembolso:${reference}`, PROMPT_ITEM),
    async save(accountId, profileId, prompts) {
      await savePromptSet(accountId, profileId, prompts, "ai");
    },
  };
}

export type AccountResearchResult = ResearchResult | { ok: false; code: "no_profile" };

export async function researchAccountPrompts(accountId: string, key: string, language: PromptLanguage, profileId?: string, deps?: ResearchDeps): Promise<AccountResearchResult> {
  const profile = await db.googleProfile.findFirst({
    where: { accountId, active: true, ...(profileId ? { id: profileId } : {}) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { id: true },
  });
  if (!profile) return { ok: false, code: "no_profile" };
  return researchPrompts(accountId, profile.id, key, language, deps ?? (await liveDeps()));
}
