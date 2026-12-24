import "server-only";

import { z } from "zod";

import { readAutoReplies, turnOffAutoReply, turnOnAutoReply, type AutoReplyOverview } from "@/features/reviews/auto-reply/auto-reply";
import { AUTO_REPLY_MAX_AGE_DAYS, AUTO_REPLY_MIN_STARS, AUTO_REPLY_PER_RUN, AUTO_REPLY_REASONS } from "@/features/reviews/auto-reply/auto-reply-model";
import { AUTO_SYNC_FREQUENCIES } from "@/features/reviews/sync/auto-sync-model";
import { BULK_DRAFT_ITEM } from "@/features/reviews/bulk-drafts";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { creditCount, PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { fail, flag, isOn, isoDate, language, unwrap } from "@/features/account-api/shared";
import { keyProfiles } from "@/features/account-api/tools/review-tools";

const profileSetting = z.object({
  profileId: z.string(),
  name: z.string(),
  status: z.enum(["off", "on", "paused"]).describe("paused: on, but nothing is sent until the reason is fixed."),
  reason: z.enum(AUTO_REPLY_REASONS).nullable().describe("Why it is paused. price_changed: turn it on again to accept the new price. google_access: connect Google Business again. ai_unavailable: retried every hour."),
  since: isoDate.nullable().describe("Reviews written from this moment on are answered. null when off."),
  acceptedCredits: z.number().nullable().describe("Price per reply accepted at turn-on. A higher one pauses it. null when off."),
  waiting: z.number().describe("New reviews that wait for their reply."),
});

const autoReplyOutput = z.object({
  creditsPerReply: z.number().describe("The price in force."),
  maxRepliesPerRun: z.number().describe("Most replies per profile in one hourly run."),
  fetchFrequency: z.enum(AUTO_SYNC_FREQUENCIES).describe("From set_review_auto_sync. off: a review is answered only after sync_reviews with all_profiles fetches it."),
  repliesWithinHours: z.number().nullable().describe("About the longest wait for a reply. null when fetchFrequency is off."),
  profiles: z.array(profileSetting),
});

function autoReplyView(overview: AutoReplyOverview) {
  return {
    creditsPerReply: overview.price,
    maxRepliesPerRun: overview.perRun,
    fetchFrequency: overview.frequency,
    repliesWithinHours: overview.withinHours,
    profiles: overview.settings.map(({ profileId, name, state, waiting }) => ({
      profileId,
      name,
      status: state.status === "blocked" ? ("paused" as const) : state.status,
      reason: state.status === "blocked" ? state.reason : null,
      since: state.status === "off" ? null : state.since.toISOString(),
      acceptedCredits: state.status === "off" ? null : state.credits,
      waiting,
    })),
  };
}

const getReviewAutoReply = defineAction({
  name: "get_review_auto_reply",
  description: "Whether new Google reviews of each profile get an automatic reply, why it is paused when it is, the price in force per reply and how soon a reply goes out. Free. The replies themselves are in list_reviews, in automaticReply.",
  scope: "read",
  method: "GET",
  path: "/reviews/auto-reply",
  input: z.object({ profile_id: z.string().min(1).max(64).optional().describe("Only this profile, from list_profiles. Omit for every connected profile.") }),
  output: autoReplyOutput,
  async run(context, args) {
    const profiles = await keyProfiles(context, args.profile_id);
    return autoReplyView(await readAutoReplies(context.accountId, profiles.filter((profile) => typeof args.profile_id !== "string" || profile.id === args.profile_id)));
  },
});

const setReviewAutoReply = defineAction({
  name: "set_review_auto_reply",
  description: `Turn automatic review replies on or off for one profile. When on, AI answers each new Google review of ${AUTO_REPLY_MIN_STARS} stars or more and publishes with no approval. Price: ${priceOf(BULK_DRAFT_ITEM)} per reply (reviewDraft in get_credits), at most ${AUTO_REPLY_PER_RUN} replies per hour. ${PRICE_NOTE} Tell the person this before you send confirm true. Reviews from before turn-on or over ${AUTO_REPLY_MAX_AGE_DAYS} days old, with fewer stars, or with a reply or draft, are left alone. off stops every reply not sent yet. Changes what the public sees on Google.`,
  scope: "run",
  method: "POST",
  path: "/reviews/auto-reply",
  destructive: true,
  input: z.object({
    profile_id: z.string().min(1).max(64).describe("Profile id from list_profiles."),
    status: z.enum(["on", "off"]),
    confirm: flag.describe("Must be true to turn it on. Without it the call answers confirm_required with the price in force."),
    max_credits: z.coerce.number().int().min(0).max(100_000).optional().describe("Refuse with confirmation_failed when one reply is more than this."),
    language: language.describe("Fallback language when a review has no text."),
  }),
  output: autoReplyOutput,
  async run(context, args) {
    const profileId = String(args.profile_id);
    await requireKeyWriter(context, profileId);
    const profile = (await keyProfiles(context, profileId)).find((item) => item.id === profileId) ?? fail("sem_perfil");
    if (args.status === "off") {
      await turnOffAutoReply(context.accountId, profile);
      return autoReplyView(await readAutoReplies(context.accountId, [profile]));
    }
    const { price } = await readAutoReplies(context.accountId, [profile]);
    if (!isOn(args.confirm)) {
      throw new AccountApiError(400, "confirm_required", `Each automatic reply takes ${creditCount(price)} at the price in force now and is published on Google with no approval. Tell the person, then send confirm true to turn it on for ${profile.name}.`);
    }
    if (typeof args.max_credits === "number" && price > args.max_credits) fail("confirmar");
    unwrap(await turnOnAutoReply(context.accountId, profile, { language: String(args.language), expectedCredits: price }));
    return autoReplyView(await readAutoReplies(context.accountId, [profile]));
  },
});

export const REVIEW_AUTO_REPLY_ACTIONS: AccountAction[] = [getReviewAutoReply, setReviewAutoReply];
