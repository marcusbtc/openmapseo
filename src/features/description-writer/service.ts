import "server-only";

import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { readLatestReading } from "@/features/health/store";
import { readOffers } from "@/features/offers/store";
import { AI_DRAFT_ITEM, realAiDeps, type AiDeps } from "@/features/posts/writing/ai-drafts";
import type { WritingLanguage } from "@/features/posts/ai-writer";
import { refundDraft } from "@/features/reviews/draft-charge";
import { db } from "@/platform/db/db";

import { DESCRIPTION_MAX_TOKENS, descriptionPrompt, readDescriptionOptions, type DescriptionFacts } from "./model";

export type DescriptionFailure = "no_profile" | "off" | "balance" | "repeat" | "ai" | "refused";

export type DescriptionOutcome = { ok: true; options: string[]; charged: number } | { ok: false; error: DescriptionFailure };

export type DescriptionRequest = { notes: string; language: WritingLanguage };

function storedList(json: string): string[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export async function descriptionFacts(accountId: string, profileId: string): Promise<DescriptionFacts | null> {
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true, name: true, city: true, category: true, categoriesJson: true } });
  if (!profile) return null;
  const [offers, latest] = await Promise.all([readOffers(accountId, profile.id), readLatestReading(accountId, profile.id)]);
  const listed = offers.ok ? offers.offers : { services: [], products: [] };
  const read = latest?.profile ?? null;
  return {
    name: profile.name,
    primaryCategory: read?.primaryCategory ?? profile.category,
    additionalCategories: read?.additionalCategories.length ? read.additionalCategories : storedList(profile.categoriesJson),
    services: [...new Set([...listed.services.map((s) => s.name), ...(read?.services ?? [])])],
    products: listed.products.map((p) => p.name),
    city: profile.city,
    currentDescription: read?.description ?? null,
  };
}

export async function writeDescriptionOptions(accountId: string, profileId: string, request: DescriptionRequest, key: string, given?: AiDeps): Promise<DescriptionOutcome> {
  const facts = await descriptionFacts(accountId, profileId);
  if (!facts) return { ok: false, error: "no_profile" };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  const reference = `description-draft:${key.slice(0, 80)}`;
  const spent = await spendCredits(accountId, AI_DRAFT_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { ok: false, error: "balance" };
  if (spent.charged === 0 && quote(AI_DRAFT_ITEM) > 0) return { ok: false, error: "repeat" };
  const answer = await deps.ask(config, { ...descriptionPrompt(facts, request.language, request.notes), maxTokens: DESCRIPTION_MAX_TOKENS });
  const reading = answer.ok ? readDescriptionOptions(answer.text, facts.name) : ({ ok: false, error: "invalid" } as const);
  if (!reading.ok) {
    await refundDraft(accountId, spent.charged, reference);
    return { ok: false, error: reading.error === "refused" ? "refused" : "ai" };
  }
  return { ok: true, options: reading.options, charged: spent.charged };
}
