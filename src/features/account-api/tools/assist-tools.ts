import "server-only";

import { z } from "zod";

import { mainBusinessId } from "@/features/businesses/main-id";
import { AI_DRAFT_ITEM } from "@/features/posts/ai-drafts";
import { OFFER_LIMITS, INCLUDES_MAX, PROPOSAL_LANGUAGES } from "@/features/proposals/model";
import { createProposal, listProposals, revokeProposalLink, type ProposalSummary } from "@/features/proposals/store";
import { ACTION_SCREENS, screenHref, type ActionScreen } from "@/features/recommendations/model";
import { getRecommendations, runRecommendations } from "@/features/recommendations/service";
import { compareWithCompetitors, COUNT_MAX, readGoalInput, reviewGoal, TARGET_DEFAULT } from "@/features/review-goal/goal";
import { competitorRivals } from "@/features/review-goal/store";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { publicUrl } from "@/platform/config";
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

const proposal = z.object({
  id: z.string(),
  prospectName: z.string(),
  source: z.enum(["profile", "pre_analysis"]),
  profileId: z.string().nullable(),
  preAnalysisId: z.string().nullable(),
  language: z.enum(PROPOSAL_LANGUAGES),
  shared: z.boolean().describe("false after revoke_proposal_link."),
  pageUrl: z.string().nullable().describe("Public page with the proposal, noindex. null after revoke_proposal_link."),
  pdfUrl: z.string().nullable().describe("Public PDF of the proposal. null after revoke_proposal_link."),
  createdAt: isoDate,
  revokedAt: isoDate.nullable(),
});

function proposalView(p: ProposalSummary, base: string) {
  return {
    id: p.id,
    prospectName: p.prospectName,
    source: p.source,
    profileId: p.profileId,
    preAnalysisId: p.preAnalysisId,
    language: p.language,
    shared: p.pagePath !== null,
    pageUrl: p.pagePath ? `${base}${p.pagePath}` : null,
    pdfUrl: p.pdfPath ? `${base}${p.pdfPath}` : null,
    createdAt: p.createdAt.toISOString(),
    revokedAt: p.revokedAt?.toISOString() ?? null,
  };
}

const CREATE_ERRORS: Record<string, AccountApiError> = {
  no_source: new AccountApiError(400, "invalid_params", "Send profile_id or pre_analysis_id."),
  no_pre_analysis: new AccountApiError(404, "not_found", "pre_analysis_id is not a stored pre-analysis of this account. run_pre_analysis answers preAnalysisId."),
  prospect_name: new AccountApiError(400, "invalid_params", `prospect_name has more than ${OFFER_LIMITS.prospectName} characters.`),
  language: new AccountApiError(400, "invalid_params", "language must be en, pt-BR or es."),
};

const createProposalAction = defineAction({
  name: "create_proposal",
  description: `Build a branded proposal PDF for a prospect from a stored pre-analysis (pre_analysis_id from run_pre_analysis) or from a profile of the account (profile_id): health score and gaps, grid ranks, reviews against the top 3 competitors and the top 5 stored What to do next actions, then the agency's own plan and price as free text. Free: it reads stored data only and makes no paid read. The agency brand from get_brand goes on it. Answers a public page and PDF link, noindex, that revoke_proposal_link turns off.`,
  scope: "write",
  method: "POST",
  path: "/proposals",
  idempotency: "replay",
  input: z.object({
    profile_id: profileId,
    pre_analysis_id: z.string().min(1).max(64).optional().describe("preAnalysisId from run_pre_analysis. Takes the place of profile_id."),
    prospect_name: z.string().max(OFFER_LIMITS.prospectName).optional().describe("Name on the cover. Omit for the business name."),
    language: z.enum(PROPOSAL_LANGUAGES).default("en"),
    plan_name: z.string().max(OFFER_LIMITS.planName).optional(),
    price: z.string().max(OFFER_LIMITS.price).optional().describe("The agency's price as text, such as R$ 890."),
    period: z.string().max(OFFER_LIMITS.period).optional().describe("Such as per month."),
    includes: z.array(z.string().max(OFFER_LIMITS.includes)).max(INCLUDES_MAX).optional().describe("What the plan includes, one item each."),
    notes: z.string().max(OFFER_LIMITS.notes).optional(),
    valid_until: z.string().max(OFFER_LIMITS.validUntil).optional().describe("Validity as text, such as January 31."),
    idempotency_key: idempotencyKey,
  }),
  output: proposal,
  async run(context, args) {
    const fromPre = typeof args.pre_analysis_id === "string";
    const profile = fromPre ? null : await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile?.id);
    const done = await createProposal(context.accountId, {
      profileId: profile?.id ?? null,
      preAnalysisId: fromPre ? String(args.pre_analysis_id) : null,
      prospectName: args.prospect_name,
      language: args.language,
      offer: { planName: args.plan_name, price: args.price, period: args.period, includes: args.includes, notes: args.notes, validUntil: args.valid_until },
    });
    if (!done.ok) {
      if (done.code === "no_profile") return fail("sem_perfil");
      throw CREATE_ERRORS[done.code] ?? new AccountApiError(400, "invalid_params", `${done.code.replace(/^offer_/, "")} is too long.`);
    }
    return proposalView(done.proposal, await publicUrl());
  },
});

const listProposalsAction = defineAction({
  name: "list_proposals",
  description: "Proposals of the account, newest first, with their public page and PDF links while shared. Free.",
  scope: "read",
  method: "GET",
  path: "/proposals",
  input: z.object({}),
  output: z.object({ proposals: z.array(proposal) }),
  async run({ accountId }) {
    const [rows, base] = await Promise.all([listProposals(accountId), publicUrl()]);
    return { proposals: rows.map((p) => proposalView(p, base)) };
  },
});

const revokeProposalLinkAction = defineAction({
  name: "revoke_proposal_link",
  description: "Turn off the public page and PDF of a proposal. The address answers 404 from then on; the proposal stays in list_proposals and the owner can still download it in the app. Free.",
  scope: "write",
  method: "POST",
  path: "/proposals/{id}/revoke",
  destructive: true,
  input: z.object({ id: z.string().min(1).max(64).describe("Proposal id from list_proposals.") }),
  output: proposal,
  async run(context, args) {
    await requireKeyWriter(context);
    const done = await revokeProposalLink(context.accountId, String(args.id));
    if (!done) return fail("nao_achado");
    return proposalView(done, await publicUrl());
  },
});

export const ASSIST_ACTIONS: AccountAction[] = [getProfileRecommendations, runProfileRecommendations, calculateReviewGoal, createProposalAction, listProposalsAction, revokeProposalLinkAction];
