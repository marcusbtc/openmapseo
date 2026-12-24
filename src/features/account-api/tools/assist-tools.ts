import "server-only";

import { z } from "zod";

import { mainBusinessId } from "@/features/businesses/main-id";
import { AI_DRAFT_ITEM } from "@/features/posts/writing/ai-drafts";
import { ACTION_SCREENS, screenHref, type ActionScreen } from "@/features/recommendations/model";
import { getRecommendations, runRecommendations } from "@/features/recommendations/service";
import { compareWithCompetitors, COUNT_MAX, readGoalInput, reviewGoal, TARGET_DEFAULT } from "@/features/review-goal/goal";
import { competitorRivals } from "@/features/review-goal/store";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { priceOf, PRICE_NOTE } from "@/features/account-api/price-text";
import { accountProfile, fail, idempotencyKey, isoDate, keyOf, profileId } from "@/features/account-api/shared";

const SCREENS = Object.keys(ACTION_SCREENS) as [ActionScreen, ...ActionScreen[]];

const action = z.object({
  title: z.string(),
  detail: z.string().describe("Why, citing the reading that motivates it."),
  screen: z.enum(SCREENS).describe("Screen of the app that does it."),
  path: z.string().describe("Path of that screen in the app, such as /app/posts."),
});

const recommendationsOutput = z.object({
  profile: z.object({ id: z.string(), name: z.string() }),
  actions: z.array(action).describe("5 to 8 actions, most impact first. Empty until run_profile_recommendations runs."),
  language: z.enum(["en", "pt-BR", "es"]).nullable(),
  builtAt: isoDate.nullable(),
  upToDate: z.boolean().describe("true when no reading arrived after the list was built, so running again answers the same list for free."),
  hasReadings: z.boolean().describe("false when the profile has no stored reading to build from."),
  creditsCharged: z.number(),
});

const RECOMMENDATION_ERRORS: Record<string, AccountApiError> = {
  no_readings: new AccountApiError(409, "no_readings", "The profile has no stored reading yet. Run run_health, run_grid or run_competitors first. Nothing was charged."),
  off: new AccountApiError(503, "not_configured", "AI writing is not configured on this server. Nothing was charged."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to build again."),
  ai: new AccountApiError(502, "ai_failed", "The AI could not build the list. The credit was returned. Try again."),
};

const views = (actions: ReadonlyArray<{ title: string; detail: string; screen: ActionScreen }>) => actions.map((a) => ({ ...a, path: screenHref(a.screen) }));
const languageOf = (value: string | null): "en" | "pt-BR" | "es" | null => (value === "en" || value === "pt-BR" || value === "es" ? value : null);

const getProfileRecommendations = defineAction({
  name: "get_profile_recommendations",
  description: "The stored What to do next list of a profile: 5 to 8 actions built by AI from its latest stored readings (health, grids, reviews, posts, insights, competitors), each with the app screen that does it. Free. upToDate says whether new readings arrived since it was built.",
  scope: "read",
  method: "GET",
  path: "/profile/recommendations",
  input: z.object({ profile_id: profileId }),
  output: recommendationsOutput,
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const view = await getRecommendations(accountId, profile.id);
    if (!view) return fail("sem_perfil");
    return { profile: { id: profile.id, name: profile.name }, actions: views(view.actions), language: languageOf(view.language), builtAt: view.builtAt?.toISOString() ?? null, upToDate: view.upToDate, hasReadings: view.hasReadings, creditsCharged: 0 };
  },
});

const runProfileRecommendations = defineAction({
  name: "run_profile_recommendations",
  description: `Build the What to do next list of a profile with AI from its latest stored readings. Makes no new paid read. Costs ${priceOf(AI_DRAFT_ITEM)} (reviewDraft in get_credits); ${PRICE_NOTE} The list is kept per profile: while no new reading arrives, running again in the same language answers the kept list for free. A failed run is not charged. The monthly report shows the list when its language matches.`,
  scope: "run",
  method: "POST",
  path: "/profile/recommendations",
  idempotency: "replay",
  input: z.object({ profile_id: profileId, language: z.enum(["en", "pt-BR", "es"]).default("en").describe("Language of the actions."), idempotency_key: idempotencyKey }),
  output: recommendationsOutput,
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const done = await runRecommendations(context.accountId, profile.id, args.language as "en" | "pt-BR" | "es", keyOf(args));
    if (!done.ok) {
      if (done.error === "balance") return fail("saldo");
      if (done.error === "no_profile") return fail("sem_perfil");
      throw RECOMMENDATION_ERRORS[done.error] ?? RECOMMENDATION_ERRORS.ai!;
    }
    return { profile: { id: profile.id, name: profile.name }, actions: views(done.actions), language: languageOf(done.language), builtAt: done.builtAt.toISOString(), upToDate: true, hasReadings: true, creditsCharged: done.charged };
  },
});

const GOAL_ERRORS: Record<string, AccountApiError> = {
  rating: new AccountApiError(400, "invalid_params", "rating must be from 1 to 5, or left out when review_count is 0."),
  count: new AccountApiError(400, "invalid_params", `review_count must be a whole number from 0 to ${COUNT_MAX}.`),
  target: new AccountApiError(400, "invalid_params", "target_rating must be from 1 to 5."),
  missing: new AccountApiError(409, "no_rating", "The profile has no stored rating or review count. Send rating and review_count."),
};

const calculateReviewGoal = defineAction({
  name: "calculate_review_goal",
  description: "How many new five-star reviews take a rating to a target, and how the profile compares with its top 3 stored competitors. Free, no AI. Leave rating and review_count out to use the profile's stored values; the comparison needs a stored competitors reading (run_competitors).",
  scope: "read",
  method: "GET",
  path: "/reviews/goal",
  input: z.object({
    profile_id: profileId,
    rating: z.coerce.number().min(0).max(5).optional().describe("Current rating. Omit to use the profile's."),
    review_count: z.coerce.number().int().min(0).max(COUNT_MAX).optional().describe("Current number of reviews. Omit to use the profile's."),
    target_rating: z.coerce.number().min(1).max(5).default(TARGET_DEFAULT).describe("Rating to reach."),
  }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }).nullable(),
    rating: z.number(),
    reviewCount: z.number(),
    targetRating: z.number(),
    fiveStarReviewsNeeded: z.number().nullable().describe("null when the target is out of reach (5.0 with any review below five stars)."),
    reachable: z.boolean(),
    averageAfter: z.number().describe("Average after those reviews, to 2 decimals."),
    competitors: z.array(
      z.object({
        name: z.string(),
        rating: z.number(),
        reviewCount: z.number(),
        fiveStarReviewsToMatchRating: z.number().nullable(),
        reviewsToPassCount: z.number(),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const explicit = args.rating !== undefined && args.review_count !== undefined;
    const id = typeof args.profile_id === "string" ? args.profile_id : await mainBusinessId(accountId);
    const row = await prisma.googleProfile.findFirst({
      where: { accountId, active: true, id: id ?? "" },
      select: { id: true, name: true, ratingHundredths: true, reviewCount: true, updatedAt: true },
    });
    if (typeof args.profile_id === "string" && !row) return fail("sem_perfil");
    const known = row ? await knownOwnRating(accountId, row) : { rating: null, reviewCount: null };
    const rating = args.rating ?? known.rating;
    const count = args.review_count ?? known.reviewCount;
    if (!explicit && (count === null || (rating === null && count !== 0))) throw GOAL_ERRORS.missing!;
    const read = readGoalInput({ rating: rating ?? "", count: count ?? 0, target: args.target_rating });
    if (!read.ok) throw GOAL_ERRORS[read.error]!;
    const goal = reviewGoal(read.input);
    const rivals = row ? await competitorRivals(accountId, row.id) : [];
    return {
      profile: row ? { id: row.id, name: row.name } : null,
      rating: read.input.rating,
      reviewCount: read.input.count,
      targetRating: read.input.target,
      fiveStarReviewsNeeded: goal.needed,
      reachable: goal.reachable,
      averageAfter: goal.average,
      competitors: compareWithCompetitors({ rating: read.input.rating, count: read.input.count }, rivals).map((c) => ({
        name: c.name,
        rating: c.rating,
        reviewCount: c.reviewCount,
        fiveStarReviewsToMatchRating: c.toMatchRating,
        reviewsToPassCount: c.toPassCount,
      })),
    };
  },
});

export const ASSIST_ACTIONS: AccountAction[] = [getProfileRecommendations, runProfileRecommendations, calculateReviewGoal];
