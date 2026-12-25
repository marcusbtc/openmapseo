import "server-only";

import { readKeywordVolumes, type VolumeResult } from "@/features/keywords/store";
import { cityOf } from "@/features/keywords/types";
import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { readOffers } from "@/features/offers/store";
import { AI_DRAFT_ITEM, aiWritingOn, realAiDeps, type AiDeps } from "@/features/posts/writing/ai-drafts";
import { refundDraft } from "@/features/reviews/draft-charge";
import { db } from "@/platform/db/db";

import { ideasPrompt, IDEAS_MAX_TOKENS, pickSuggestions, readIdeas, searchTermTotals, type Suggestion, type SuggestionInput } from "./model";

const TERM_MONTHS = 6;
const TRACKED_ROWS = 60;

type ProfileFacts = { id: string; name: string; city: string | null; category: string | null; categoriesJson: string; googleLocation: string | null };

async function profileFacts(accountId: string, profileId: string): Promise<ProfileFacts | null> {
  return db.googleProfile.findFirst({
    where: { id: profileId, accountId, active: true },
    select: { id: true, name: true, city: true, category: true, categoriesJson: true, googleLocation: true },
  });
}

export function stringList(json: string): string[] {
  try {
    const value = JSON.parse(json) as unknown;
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];
  } catch {
    return [];
  }
}

function monthsBack(month: string, count: number): string {
  const [year, mon] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year!, mon! - 1 - (count - 1), 1));
  return date.toISOString().slice(0, 7);
}

export async function searchTerms(accountId: string, location: string | null) {
  if (!location) return [];
  const latest = await db.searchTermMonth.findFirst({ where: { accountId, location }, orderBy: { month: "desc" }, select: { month: true } });
  if (!latest) return [];
  const rows = await db.searchTermMonth.findMany({ where: { accountId, location, month: { gte: monthsBack(latest.month, TERM_MONTHS) } }, select: { term: true, impressions: true, below: true } });
  return searchTermTotals(rows);
}

export async function trackedKeywords(accountId: string, profileId: string): Promise<string[]> {
  const [grids, campaigns, ranks] = await Promise.all([
    db.gridReading.findMany({ where: { accountId, profileId, source: "real" }, orderBy: { readAt: "desc" }, take: TRACKED_ROWS, select: { keyword: true } }),
    db.gridCampaign.findMany({ where: { accountId, profileId }, select: { keywordsJson: true } }),
    db.organicRank.findMany({ where: { accountId, profileId }, orderBy: { doneAt: "desc" }, take: TRACKED_ROWS, select: { keyword: true } }),
  ]);
  return [...grids.map((g) => g.keyword), ...campaigns.flatMap((c) => stringList(c.keywordsJson)), ...ranks.map((r) => r.keyword)];
}

async function suggestionInput(accountId: string, profile: ProfileFacts, exclude: readonly string[]): Promise<SuggestionInput> {
  const [offers, terms, tracked] = await Promise.all([readOffers(accountId, profile.id), searchTerms(accountId, profile.googleLocation), trackedKeywords(accountId, profile.id)]);
  return {
    businessName: profile.name,
    city: profile.city,
    primaryCategory: profile.category,
    additionalCategories: stringList(profile.categoriesJson),
    searchTerms: terms,
    services: offers.ok ? offers.offers.services.map((s) => s.name) : [],
    products: offers.ok ? offers.offers.products.map((p) => p.name) : [],
    tracked,
    exclude,
  };
}

export type SuggestionsView = { profile: { id: string; name: string; city: string | null }; suggestions: Suggestion[] };

export async function keywordSuggestions(accountId: string, profileId: string, exclude: readonly string[] = []): Promise<SuggestionsView | null> {
  const profile = await profileFacts(accountId, profileId);
  if (!profile) return null;
  const input = await suggestionInput(accountId, profile, exclude);
  return { profile: { id: profile.id, name: profile.name, city: profile.city }, suggestions: pickSuggestions(input) };
}

const STARTER_SOURCES: readonly Suggestion["source"][] = ["category", "service", "product"];
const STARTERS_MAX = 6;

export async function starterKeywords(accountId: string, profileId: string | null): Promise<string[]> {
  const view = profileId ? await keywordSuggestions(accountId, profileId) : null;
  return (view?.suggestions ?? []).flatMap((item) => (STARTER_SOURCES.includes(item.source) ? [item.keyword] : [])).slice(0, STARTERS_MAX);
}

export function keywordIdeasCredits(): number {
  return quote(AI_DRAFT_ITEM);
}

export async function keywordIdeasOn(): Promise<boolean> {
  return aiWritingOn();
}

export type IdeasOutcome = { ok: true; ideas: Suggestion[]; charged: number } | { ok: false; error: "no_profile" | "off" | "balance" | "repeat" | "ai" };

export async function keywordIdeas(accountId: string, profileId: string, language: string, key: string, known: readonly string[] = [], given?: AiDeps): Promise<IdeasOutcome> {
  const profile = await profileFacts(accountId, profileId);
  if (!profile) return { ok: false, error: "no_profile" };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  const input = await suggestionInput(accountId, profile, []);
  const taken = [...known, ...pickSuggestions(input).map((s) => s.keyword)];
  const reference = `keyword-ideas:${key.slice(0, 80)}`;
  const spent = await spendCredits(accountId, AI_DRAFT_ITEM, 1, reference, { source: "real" });
  if (!spent.ok) return { ok: false, error: "balance" };
  if (spent.charged === 0 && quote(AI_DRAFT_ITEM) > 0) return { ok: false, error: "repeat" };
  const prompt = ideasPrompt({ name: profile.name, category: profile.category, city: profile.city, services: input.services, known: taken }, language);
  const answer = await deps.ask(config, { ...prompt, maxTokens: IDEAS_MAX_TOKENS });
  const ideas = answer.ok ? readIdeas(answer.text, taken) : [];
  if (!ideas.length) {
    await refundDraft(accountId, spent.charged, reference);
    return { ok: false, error: "ai" };
  }
  return { ok: true, ideas: ideas.map((keyword) => ({ keyword, source: "ai" as const, searches: null, below: null })), charged: spent.charged };
}

export async function profileCity(accountId: string, profileId: string | null) {
  if (!profileId) return null;
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { city: true } });
  return profile ? cityOf(profile.city ?? "") : null;
}

export async function suggestionVolumes(accountId: string, profileId: string | null, keywords: readonly string[], key: string): Promise<VolumeResult | { ok: false; code: "no_city" }> {
  const city = await profileCity(accountId, profileId);
  if (!city) return { ok: false, code: "no_city" };
  return readKeywordVolumes(accountId, city, keywords, key);
}
