import "server-only";

import { z } from "zod";

import { readCompetitorsState } from "@/features/competitors/store";
import { liveSentimentDeps } from "@/features/sentiment/live";
import { advanceSentiment, competitorQuote, latestSentiments, ownQuote, runOwnSentiment, startCompetitorSentiment, type SentimentFailure, type SentimentView } from "@/features/sentiment/run";
import { COMPETITOR_ANALYZED, COMPETITOR_ITEM, COMPETITOR_READ, COMPETITORS_PER_RUN, OWN_ITEM, OWN_MAX_REVIEWS, REVIEWS_PER_UNIT, THEMES } from "@/features/sentiment/themes";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { accountProfile, fail, idempotencyKey, isoDate, keyOf, profileId, profileRef } from "@/features/account-api/shared";

const share = z.object({
  theme: z.enum(THEMES),
  mentions: z.number().describe("Reviews that talk about the theme."),
  positive: z.number(),
  negative: z.number(),
  positiveShare: z.number().describe("Percent of the mentions that are positive."),
  negativeShare: z.number().describe("Percent of the mentions that are negative."),
  reach: z.number().describe("Percent of the analysed reviews that mention the theme."),
});

const analysis = z.object({
  id: z.string(),
  subject: z.enum(["own", "competitor"]),
  placeId: z.string().nullable().describe("Google Place ID of the competitor. null for the profile itself."),
  name: z.string(),
  status: z.enum(["running", "reading", "ready", "failed"]).describe("reading waits for the competitor's reviews; call get_review_themes again in a minute."),
  reviewCount: z.number().describe("Reviews with text that were analysed."),
  themes: z.array(share),
  credits: z.number().describe("Credits this analysis cost. 0 after a refund."),
  error: z.string().nullable(),
  createdAt: isoDate,
});

function failed(result: SentimentFailure): never {
  if (result.code === "balance") return fail("saldo");
  if (result.code === "confirm") return fail("confirmar");
  if (result.code === "profile") return fail("sem_perfil");
  return fail(`themes_${result.code}`);
}

const view = (row: SentimentView) => row;

const getReviewThemes = defineAction({
  name: "get_review_themes",
  description: "The latest review themes of a profile and of the competitors it was compared with: for each theme, how many reviews mention it and the positive and negative share. Analyses still reading move forward on this call. Also returns what run_review_themes would cost now. Free.",
  scope: "read",
  method: "GET",
  path: "/review-themes",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: profileRef,
    own: analysis.nullable(),
    competitors: z.array(analysis),
    nextRun: z.object({ reviews: z.number().describe("Stored reviews with text that a new run would analyse."), credits: z.number() }),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const latest = await latestSentiments(accountId, profile.id);
    const deps = await liveSentimentDeps(accountId);
    const competitors = await Promise.all(latest.competitors.map(async (row) => (row.status === "reading" ? ((await advanceSentiment(accountId, row.id, deps)) ?? row) : row)));
    const quoted = await ownQuote(accountId, profile.id);
    return { profile: { id: profile.id, name: profile.name }, own: latest.own ? view(latest.own) : null, competitors: competitors.map(view), nextRun: { reviews: quoted.reviews, credits: quoted.credits } };
  },
});

const runReviewThemes = defineAction({
  name: "run_review_themes",
  description: `Group a profile's stored reviews into themes (${THEMES.join(", ")}) with the AI model, each marked positive or negative. Reads up to ${OWN_MAX_REVIEWS} of the newest reviews with text. Costs ${priceOf(OWN_ITEM)} for every ${REVIEWS_PER_UNIT} reviews, rounded up (reviewDraft in get_credits); get_review_themes has nextRun.credits. ${PRICE_NOTE} A failed analysis is refunded.`,
  scope: "run",
  method: "POST",
  path: "/review-themes",
  idempotency: "native",
  input: z.object({ profile_id: profileId, max_credits: z.coerce.number().int().min(0).max(100_000).optional().describe("Refuse with confirmation_failed when the analysis would cost more than this."), idempotency_key: idempotencyKey }),
  output: z.object({ analysis, creditsCharged: z.number() }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const quoted = await ownQuote(accountId, profile.id);
    if (typeof args.max_credits === "number" && quoted.credits > args.max_credits) return fail("confirmar");
    const result = await runOwnSentiment(accountId, profile.id, { confirmedCost: quoted.credits, key: keyOf(args) }, await liveSentimentDeps(accountId));
    if (!result.ok) return failed(result);
    return { analysis: view(result.analysis), creditsCharged: result.charged };
  },
});

const runCompetitorReviewThemes = defineAction({
  name: "run_competitor_review_themes",
  description: `Compare review themes with up to ${COMPETITORS_PER_RUN} competitors from the latest get_competitors read: reads each competitor's ${COMPETITOR_READ} newest reviews and analyses up to ${COMPETITOR_ANALYZED} with text. Costs ${priceOf(COMPETITOR_ITEM)} per competitor (competitorReviewThemes in get_credits). ${PRICE_NOTE} A read or analysis that fails is refunded. Reading takes a few minutes; poll get_review_themes.`,
  scope: "run",
  method: "POST",
  path: "/review-themes/competitors",
  idempotency: "native",
  input: z.object({
    profile_id: profileId,
    place_ids: z.array(z.string().min(1).max(200)).min(1).max(COMPETITORS_PER_RUN).describe("Competitor placeId values from get_competitors."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ analyses: z.array(analysis), creditsCharged: z.number() }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const ids = args.place_ids as string[];
    const state = await readCompetitorsState(accountId, profile.id);
    const chosen = (state.ultima?.leitura.competitors ?? []).filter((competitor) => ids.includes(competitor.placeId));
    if (chosen.length !== new Set(ids).size) return fail("sem_concorrente");
    const deps = await liveSentimentDeps(accountId);
    const key = keyOf(args);
    const analyses: SentimentView[] = [];
    let charged = 0;
    for (const competitor of chosen) {
      const result = await startCompetitorSentiment(accountId, profile.id, { placeId: competitor.placeId, name: competitor.name, latitude: competitor.latitude, longitude: competitor.longitude }, { confirmedCost: competitorQuote(), key: `${key}:${competitor.placeId}` }, deps);
      if (!result.ok) {
        if (analyses.length) break;
        return failed(result);
      }
      analyses.push(result.analysis);
      charged += result.charged;
    }
    return { analyses: analyses.map(view), creditsCharged: charged };
  },
});

export const THEME_ACTIONS: AccountAction[] = [getReviewThemes, runReviewThemes, runCompetitorReviewThemes];
