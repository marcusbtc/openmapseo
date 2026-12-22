import "server-only";

import { z } from "zod";

import { accountReviewsContext, readAccount } from "@/features/reviews/account";
import { approveMany, APPROVE_MAX, PUBLISH_PER_RUN } from "@/features/reviews/bulk-publish";
import { BULK_DRAFT_ITEM, BULK_DRAFT_MAX, bulkDraftCost, draftMany } from "@/features/reviews/bulk-drafts";
import { dayAfter, dayStart, EMPTY_FILTER, locationsOf, type InboxRow, type InboxState } from "@/features/reviews/inbox";
import { discardDrafts, draftableNames, inboxProfiles, listInbox, neverFetched } from "@/features/reviews/inbox-store";
import { syncInbox } from "@/features/reviews/inbox-sync";
import { readAutoSync, saveAutoSync } from "@/features/reviews/auto-sync";
import { AUTO_SYNC_FREQUENCIES } from "@/features/reviews/auto-sync-model";
import { anthropicFromEnv } from "@/platform/ai/anthropic";
import { filter, publishableText, type PhaseKind, type Review, type Stars } from "@/features/reviews/machine";
import { approveReply, draftReply, publishReply, rejectReply, syncGoogleReviews } from "@/features/reviews/replies";
import { isGoogleReview } from "@/platform/google-business/replies-api";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter, keyOwner } from "@/features/account-api/owner";
import { checkGoogleProfile, fail, flag, googleProfileId, idempotencyKey, isOn, isoDate, keyOf, language, pageLimit, pageOffset, unwrap } from "@/features/account-api/shared";

const PHASES = { no_draft: "sem_rascunho", awaiting_approval: "aguardando", approved: "aprovada", published: "publicada" } as const satisfies Record<string, PhaseKind>;
type PhaseName = keyof typeof PHASES;
type AnyPhase = PhaseName | "publishing" | "failed";
const PHASE_NAMES: [AnyPhase, ...AnyPhase[]] = ["no_draft", "awaiting_approval", "approved", "published", "publishing", "failed"];
const INBOX_PHASE: Record<InboxState, AnyPhase> = { none: "no_draft", drafting: "no_draft", awaiting: "awaiting_approval", approved: "approved", publishing: "publishing", published: "published", failed: "failed" };
const PHASE_STATES: Record<string, InboxState[]> = { no_draft: ["none", "drafting"], awaiting_approval: ["awaiting"], approved: ["approved"], published: ["published"], publishing: ["publishing"], failed: ["failed"] };
const PHASE_NAME = Object.fromEntries(Object.entries(PHASES).map(([name, kind]) => [kind, name])) as Record<PhaseKind, PhaseName>;
const SIGNAL = { nova: "new", mudou: "changed", visto: "seen" } as const;

const NEEDS_SYNC_HINT = "No review of these profiles has been fetched from Google yet. Call sync_reviews with all_profiles=true (needs the write scope), then call list_reviews again.";

const reviewId = z.string().min(1).max(300).describe("Review id from list_reviews.");

const review = z.object({
  id: z.string(),
  author: z.string(),
  stars: z.number().describe("1 to 5."),
  text: z.string(),
  createdAt: z.string(),
  replyOnGoogle: z.string().nullable().describe("The reply that is live on Google, when there is one."),
  signal: z.enum(["new", "changed", "seen"]),
  phase: z.enum(PHASE_NAMES).describe("Where the reply draft is."),
  draft: z.string().nullable().describe("The reply text. null in phase no_draft."),
  publishedAt: z.string().nullable(),
  canPublish: z.boolean().describe("true when publish_review_reply can send the approved reply to Google."),
  profile: z.object({ id: z.string().nullable(), name: z.string() }).nullable().describe("The profile the review belongs to. Set with all_profiles; null otherwise."),
  error: z.object({ code: z.string(), text: z.string().nullable().describe("Google's own message, when Google sent one.") }).nullable().describe("Why the last publish failed, in phase failed."),
});

function view(item: Review) {
  const phase = item.fase;
  return {
    id: item.id,
    author: item.autor,
    stars: item.estrelas,
    text: item.texto,
    createdAt: item.criadaEm,
    replyOnGoogle: item.respostaGoogle,
    signal: SIGNAL[item.sinal],
    phase: PHASE_NAME[phase.tipo],
    draft: phase.tipo === "sem_rascunho" ? null : phase.texto,
    publishedAt: phase.tipo === "publicada" ? phase.em : null,
    canPublish: isGoogleReview(item.id) && publishableText(item) !== null,
    profile: null,
    error: null,
  };
}

function inboxView(row: InboxRow) {
  return {
    id: row.id,
    author: row.author,
    stars: row.stars,
    text: row.text,
    createdAt: row.reviewedAt,
    replyOnGoogle: row.googleReply,
    signal: "seen" as const,
    phase: INBOX_PHASE[row.state],
    draft: row.draft,
    publishedAt: row.publishedAt,
    canPublish: row.state === "approved" || row.state === "awaiting" || row.state === "failed",
    profile: { id: row.profileId, name: row.profileName },
    error: row.error,
  };
}

async function visibleTo(context: AccountContext): Promise<string[] | null> {
  return (await keyOwner(context))?.profiles ?? null;
}

async function keyProfiles(context: AccountContext, profileId: unknown) {
  const profiles = await inboxProfiles(context.accountId, await visibleTo(context));
  if (typeof profileId === "string" && !profiles.some((profile) => profile.id === profileId)) fail("sem_perfil");
  return profiles;
}

async function findReview(accountId: string, id: unknown): Promise<Review> {
  const found = (await readAccount(accountId)).avaliacoes.find((a) => a.id === id);
  return found ?? fail("nao_encontrada");
}

const dateArg = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const listReviews = defineAction({
  name: "list_reviews",
  description: "Reviews with the reply draft and its phase. By default the reviews of the Google business the connection follows; all_profiles=true (or profile_id) lists every connected profile in one list, newest first, with the profile of each review. Run sync_reviews first to bring new ones from Google; with all_profiles, needsSync=true means the list was never fetched.",
  scope: "read",
  method: "GET",
  path: "/reviews",
  input: z.object({
    all_profiles: flag.describe("true for the reviews of every connected profile, the list that draft_review_replies_bulk and approve_review_replies_bulk work on."),
    profile_id: z.string().min(1).max(64).optional().describe("Only reviews of this profile, from list_profiles. Implies all_profiles."),
    stars: z.coerce.number().int().min(1).max(5).optional().describe("Only reviews with this rating."),
    min_stars: z.coerce.number().int().min(1).max(5).optional().describe("Only reviews with at least this rating. With all_profiles."),
    phase: z.enum(PHASE_NAMES).optional(),
    unanswered: flag.describe("true for reviews without a reply on Google."),
    replied: flag.describe("true for reviews with a reply on Google, false for reviews without one. With all_profiles."),
    since: dateArg.optional().describe("Only reviews written on or after this day, YYYY-MM-DD. With all_profiles."),
    until: dateArg.optional().describe("Only reviews written on or before this day, YYYY-MM-DD. With all_profiles."),
    changed: flag.describe("true for reviews that are new or changed since they were last seen."),
    limit: pageLimit,
    offset: pageOffset,
  }),
  output: z.object({
    total: z.number().describe("Reviews that match the filters, before limit and offset."),
    reviews: z.array(review),
    needsSync: z.boolean().optional().describe("With all_profiles or profile_id. true when no review of these profiles was ever fetched from Google, so the empty list means not fetched yet, not no reviews: call sync_reviews with all_profiles=true (write scope), then list again."),
    hint: z.string().optional().describe("What to do next, when needsSync is true."),
  }),
  async run(context, args) {
    const offset = Number(args.offset);
    if (isOn(args.all_profiles) || typeof args.profile_id === "string") {
      const profiles = await keyProfiles(context, args.profile_id);
      const minStars = typeof args.min_stars === "number" ? args.min_stars : 1;
      const stars = typeof args.stars === "number" ? [args.stars] : minStars > 1 ? [1, 2, 3, 4, 5].filter((n) => n >= minStars) : null;
      const replied = isOn(args.unanswered) || args.replied === false || args.replied === "false" ? false : isOn(args.replied) ? true : null;
      const page = await listInbox(
        context.accountId,
        profiles,
        { ...EMPTY_FILTER, profileId: typeof args.profile_id === "string" ? args.profile_id : null, stars, replied, states: typeof args.phase === "string" ? PHASE_STATES[args.phase] ?? null : null, since: dayStart(args.since), until: dayAfter(args.until) },
        { offset, limit: Number(args.limit) },
      );
      const needsSync = page.total === 0 && (await neverFetched(context.accountId, profiles.filter((profile) => typeof args.profile_id !== "string" || profile.id === args.profile_id)));
      return { total: page.total, reviews: page.rows.map(inboxView), needsSync, ...(needsSync ? { hint: NEEDS_SYNC_HINT } : {}) };
    }
    const state = await readAccount(context.accountId);
    const phase = typeof args.phase === "string" && args.phase in PHASES ? PHASES[args.phase as PhaseName] : null;
    const found = filter(state.avaliacoes, {
      estrelas: typeof args.stars === "number" ? [args.stars as Stars] : null,
      fase: phase,
      changeOnly: isOn(args.changed),
      onlyUnansweredGoogle: isOn(args.unanswered),
    });
    const kept = typeof args.phase === "string" && !(args.phase in PHASES) ? [] : found;
    return { total: kept.length, reviews: kept.slice(offset, offset + Number(args.limit)).map(view) };
  },
});

const getReview = defineAction({
  name: "get_review",
  description: "One review with its reply draft and phase.",
  scope: "read",
  method: "GET",
  path: "/reviews/detail",
  input: z.object({ id: reviewId }),
  output: review,
  async run({ accountId }, args) {
    return view(await findReview(accountId, args.id));
  },
});

const locationResult = z.object({
  profileId: z.string(),
  name: z.string(),
  status: z.enum(["synced", "waiting", "failed", "stopped"]).describe("waiting: fetched less than 10 minutes ago, or past the limit of profiles per run; it is fetched on a later call."),
  reviews: z.number().nullable(),
  error: z.string().nullable(),
  until: isoDate.nullable().describe("When this profile can be fetched again."),
});

const syncReviews = defineAction({
  name: "sync_reviews",
  description: "Fetch reviews from Google and store them. Free. Needs Google Business Profile connected. With all_profiles=true every connected profile is fetched, at most every 10 minutes per profile and at most 20 profiles per call, so Google's limits hold; call again for the rest.",
  scope: "write",
  method: "POST",
  path: "/reviews/sync",
  input: z.object({ profile_id: googleProfileId, all_profiles: flag.describe("true to fetch every connected profile into the all-profiles list.") }),
  output: z.object({ total: z.number().describe("Reviews stored after the sync, or fetched in this call with all_profiles."), locations: z.array(locationResult).optional().describe("One entry per profile, with all_profiles.") }),
  async run(context, args) {
    const { accountId } = context;
    if (isOn(args.all_profiles)) {
      await requireKeyWriter(context);
      const done = unwrap(await syncInbox(accountId, { allowed: await visibleTo(context) }));
      return { total: done.reviews, locations: done.locations.map((item) => ({ profileId: item.profileId, name: item.name, status: item.status, reviews: item.reviews, error: item.error, until: item.until })) };
    }
    await checkGoogleProfile(accountId, args);
    const done = unwrap(await syncGoogleReviews(accountId));
    return { total: done.total };
  },
});

const autoSyncOutput = z.object({
  frequency: z.enum(AUTO_SYNC_FREQUENCIES).describe("off, every_6_hours (the default) or daily."),
  lastSyncedAt: isoDate.nullable().describe("When the reviews of the key's profiles were last fetched from Google, by hand or automatically. null before the first fetch."),
  nextRunAt: isoDate.nullable().describe("About when the next automatic fetch runs. The server checks every hour. null when off."),
});

function autoSyncView(setting: Awaited<ReturnType<typeof readAutoSync>>) {
  return { frequency: setting.frequency, lastSyncedAt: setting.lastSyncedAt?.toISOString() ?? null, nextRunAt: setting.nextRunAt?.toISOString() ?? null };
}

const getReviewAutoSync = defineAction({
  name: "get_review_auto_sync",
  description: "How often the server fetches the reviews of every connected profile on its own, when it last fetched them and about when it runs next. Free. New reviews land in the all-profiles list and send the new-review alerts.",
  scope: "read",
  method: "GET",
  path: "/reviews/auto-sync",
  input: z.object({}),
  output: autoSyncOutput,
  async run(context) {
    return autoSyncView(await readAutoSync(context.accountId, { allowed: await visibleTo(context) }));
  },
});

const setReviewAutoSync = defineAction({
  name: "set_review_auto_sync",
  description: "Set how often the server fetches the reviews of every connected profile on its own: off, every_6_hours (the default) or daily. Free. The person who created the key must still be able to change the account.",
  scope: "write",
  method: "POST",
  path: "/reviews/auto-sync",
  input: z.object({ frequency: z.enum(AUTO_SYNC_FREQUENCIES).describe("off, every_6_hours or daily.") }),
  output: autoSyncOutput,
  async run(context, args) {
    await requireKeyWriter(context);
    await saveAutoSync(context.accountId, args.frequency as (typeof AUTO_SYNC_FREQUENCIES)[number]);
    return autoSyncView(await readAutoSync(context.accountId, { allowed: await visibleTo(context) }));
  },
});

const draftReviewReply = defineAction({
  name: "draft_review_reply",
  description: `Write a reply draft for a review. Costs ${priceOf(BULK_DRAFT_ITEM)} when the server writes it with AI; a template reply is free when AI is not configured. ${PRICE_NOTE} A review that already has a draft returns it at no cost. The draft waits for approve_review_reply.`,
  scope: "run",
  method: "POST",
  path: "/reviews/draft",
  idempotency: "native",
  input: z.object({ id: reviewId, language: language.describe("Fallback language when the review has no text."), idempotency_key: idempotencyKey }),
  output: z.object({ id: z.string(), draft: z.string(), creditsCharged: z.number(), repeated: z.boolean().describe("true when the review already had a draft and nothing was charged.") }),
  async run({ accountId }, args) {
    const found = await findReview(accountId, args.id);
    if (found.fase.tipo === "aguardando") return { id: found.id, draft: found.fase.texto, creditsCharged: 0, repeated: true };
    const context = accountReviewsContext(accountId, String(args.language));
    const done = unwrap(await draftReply(context, found.id, keyOf(args)));
    return { id: found.id, draft: done.text, creditsCharged: done.charged, repeated: false };
  },
});

const approveReviewReply = defineAction({
  name: "approve_review_reply",
  description: "Approve the reply draft of a review so it can be published. Free.",
  scope: "write",
  method: "POST",
  path: "/reviews/approve",
  input: z.object({ id: reviewId }),
  output: review,
  async run({ accountId }, args) {
    unwrap(await approveReply(accountId, String(args.id)));
    return view(await findReview(accountId, args.id));
  },
});

const rejectReviewReply = defineAction({
  name: "reject_review_reply",
  description: "Discard the reply draft that waits for approval. The review goes back to no_draft. Free.",
  scope: "write",
  method: "POST",
  path: "/reviews/reject",
  input: z.object({ id: reviewId }),
  output: review,
  async run({ accountId }, args) {
    unwrap(await rejectReply(accountId, String(args.id)));
    return view(await findReview(accountId, args.id));
  },
});

const publishReviewReply = defineAction({
  name: "publish_review_reply",
  description: "Publish the approved reply on Google. Send the approved text back in text: the call fails when it differs, so only the text that was approved goes out. A reply that is already published answers 409 wrong_phase, so a retry cannot publish twice. Needs Google Business connected.",
  scope: "run",
  method: "POST",
  path: "/reviews/publish",
  destructive: true,
  input: z.object({ id: reviewId, text: z.string().min(1).max(4000).describe("The approved reply, exactly as get_review returns it in draft."), profile_id: googleProfileId }),
  output: z.object({ id: z.string(), published: z.literal(true), text: z.string().describe("The reply as it went to Google.") }),
  async run({ accountId }, args) {
    await checkGoogleProfile(accountId, args);
    await findReview(accountId, args.id);
    const done = unwrap(await publishReply(accountId, String(args.id), String(args.text).replace(/\r\n/g, "\n")));
    return { id: String(args.id), published: true as const, text: done.text };
  },
});


const bulkItem = z.object({ id: z.string(), status: z.enum(["drafted", "skipped", "failed"]), draft: z.string().nullable(), creditsCharged: z.number(), code: z.string().nullable().describe("Why it was skipped or failed: fase (already has a draft or a reply), saldo (not enough credits), ia (the AI failed; refunded), nao_encontrada, repetida.") });

const draftReviewRepliesBulk = defineAction({
  name: "draft_review_replies_bulk",
  description: `Write AI reply drafts for many reviews of the all-profiles list in one call. Send ids, or unreplied_min_stars to draft the newest reviews without a reply at or above that rating. Costs ${priceOf(BULK_DRAFT_ITEM)} per draft (reviewDraft in get_credits); each draft is charged on its own and a draft that fails is refunded. ${PRICE_NOTE} At most ${BULK_DRAFT_MAX} per call. Drafts wait for approve_review_replies_bulk.`,
  scope: "run",
  method: "POST",
  path: "/reviews/draft-bulk",
  idempotency: "native",
  input: z.object({
    ids: z.array(reviewId).min(1).max(BULK_DRAFT_MAX).optional().describe("Review ids from list_reviews with all_profiles."),
    unreplied_min_stars: z.coerce.number().int().min(1).max(5).optional().describe("Instead of ids: the newest reviews without a reply and without a draft, at or above this rating."),
    profile_id: z.string().min(1).max(64).optional().describe("With unreplied_min_stars: only this profile."),
    max_credits: z.coerce.number().int().min(0).max(100_000).optional().describe("Refuse the call with confirmation_failed when the drafts would cost more than this."),
    language: language.describe("Fallback language when a review has no text."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ requested: z.number(), drafted: z.number(), failed: z.number(), skipped: z.number(), creditsCharged: z.number(), creditsRefunded: z.number(), results: z.array(bulkItem) }),
  async run(context, args) {
    await requireKeyWriter(context);
    const profiles = await keyProfiles(context, args.profile_id);
    const names = Array.isArray(args.ids)
      ? (args.ids as string[])
      : typeof args.unreplied_min_stars === "number"
        ? await draftableNames(context.accountId, profiles, { profileId: typeof args.profile_id === "string" ? args.profile_id : null, minStars: args.unreplied_min_stars }, BULK_DRAFT_MAX)
        : (() => {
            throw new AccountApiError(400, "invalid_params", "Send ids or unreplied_min_stars.");
          })();
    if (!names.length) return { requested: 0, drafted: 0, failed: 0, skipped: 0, creditsCharged: 0, creditsRefunded: 0, results: [] };
    if (typeof args.max_credits === "number" && bulkDraftCost(names.length, anthropicFromEnv() !== null) > args.max_credits) fail("confirmar");
    const done = unwrap(await draftMany(context.accountId, profiles, { names, language: String(args.language) }, keyOf(args)));
    return {
      requested: names.length,
      drafted: done.drafted,
      failed: done.failed,
      skipped: done.skipped,
      creditsCharged: done.charged,
      creditsRefunded: done.refunded,
      results: done.results.map((item) => ({ id: item.id, status: item.status, draft: item.text, creditsCharged: item.charged, code: item.code })),
    };
  },
});

const approveResult = z.object({
  id: z.string(),
  status: z.enum(["published", "failed", "skipped", "queued"]).describe("queued: approved, waits for the next call because of the per-call limit or a Google limit."),
  text: z.string().nullable().describe("The reply as it went to Google."),
  error: z.object({ code: z.string(), message: z.string().nullable().describe("Google's own message, when Google sent one.") }).nullable(),
});

const approveReviewRepliesBulk = defineAction({
  name: "approve_review_replies_bulk",
  description: `Approve drafts of the all-profiles list and publish them on Google, each to its own profile. Send text to replace a draft before it goes out. A reply is published once: a review that is already published, publishing or replied on Google is skipped, so a repeated call cannot post twice. At most ${PUBLISH_PER_RUN} replies go to Google per call; the rest stay approved as queued for the next call. Free. Changes what the public sees on Google.`,
  scope: "run",
  method: "POST",
  path: "/reviews/approve-bulk",
  destructive: true,
  input: z.object({
    items: z.array(z.object({ id: reviewId, text: z.string().min(1).max(4000).optional().describe("Edited reply. Omit to publish the draft as it is.") }).strict()).min(1).max(APPROVE_MAX),
    confirm: z.literal(true).describe("Must be true. The replies go public on Google."),
  }),
  output: z.object({ published: z.number(), failed: z.number(), skipped: z.number(), queued: z.number(), results: z.array(approveResult) }),
  async run(context, args) {
    await requireKeyWriter(context);
    const profiles = await keyProfiles(context, undefined);
    const items = (args.items as Array<{ id: string; text?: string }>).map((item) => ({ id: item.id, text: item.text ?? null }));
    const done = unwrap(await approveMany(context.accountId, profiles, items));
    return {
      published: done.published,
      failed: done.failed,
      skipped: done.skipped,
      queued: done.queued,
      results: done.results.map((item) => ({ id: item.id, status: item.status, text: item.text, error: item.code ? { code: item.code, message: item.message } : null })),
    };
  },
});

const discardReviewRepliesBulk = defineAction({
  name: "discard_review_replies_bulk",
  description: `Discard reply drafts of the all-profiles list that wait for approval, were approved but not sent yet, or failed, as Discard selected in the app. The reviews go back to no_draft and nothing is sent to Google. Replies already published are left alone. At most ${APPROVE_MAX} per call. Free.`,
  scope: "write",
  method: "POST",
  path: "/reviews/discard-bulk",
  input: z.object({ ids: z.array(reviewId).min(1).max(APPROVE_MAX).describe("Review ids from list_reviews with all_profiles.") }),
  output: z.object({ discarded: z.number().describe("Drafts discarded. Ids that had no draft to discard are not counted.") }),
  async run(context, args) {
    await requireKeyWriter(context);
    const profiles = await keyProfiles(context, undefined);
    const discarded = await discardDrafts(context.accountId, args.ids as string[], locationsOf(profiles, { profileId: null }));
    return { discarded };
  },
});

export const REVIEW_ACTIONS: AccountAction[] = [listReviews, getReview, syncReviews, getReviewAutoSync, setReviewAutoSync, draftReviewReply, approveReviewReply, rejectReviewReply, publishReviewReply, draftReviewRepliesBulk, approveReviewRepliesBulk, discardReviewRepliesBulk];
