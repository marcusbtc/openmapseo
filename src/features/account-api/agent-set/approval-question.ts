import "server-only";

import { campaignCost, CAMPAIGN_FREQUENCIES } from "@/features/campaigns/model";
import { readBalance } from "@/features/gbp/balance";
import { DEFAULT_LEVEL, gridShape, type GridLevel } from "@/features/grid/model";
import { db } from "@/platform/db/db";

import type { AccountAction, AccountContext } from "../action";
import { keyOwner } from "../owner";
import { findPost } from "../tools/calendar-post";

type Arguments = Record<string, unknown>;
type Business = { id: string; name: string; city: string | null; googleLocation: string | null; favorite: boolean };

const nameOf = (business: Business | undefined) => (business ? [business.name, business.city].filter(Boolean).join(", ") : "a business that this key does not see");
const priceSentences = (description: string) => description.split(/(?<=[.;])\s+/).filter((sentence) => /credit/i.test(sentence) && !/get_credits/.test(sentence)).join(" ");

async function visibleBusinesses(context: AccountContext): Promise<Business[]> {
  const visible = (await keyOwner(context))?.profiles;
  return db.googleProfile.findMany({
    where: { accountId: context.accountId, active: true, ...(visible ? { id: { in: visible } } : {}) },
    select: { id: true, name: true, city: true, googleLocation: true, favorite: true },
  });
}

function measurement(args: Arguments, where: string, keywords: string[]): string | null {
  const shape = gridShape({ size: args.size ?? 7, pins: args.pins, spacingKm: args.spacing_km });
  if (!shape) return null;
  const frequency = CAMPAIGN_FREQUENCIES.find((item) => item === args.frequency) ?? "weekly";
  const cost = campaignCost({ size: shape.size, pins: shape.pins, level: (args.level as GridLevel | undefined) ?? DEFAULT_LEVEL }, keywords.length, frequency);
  const what = `It measures ${keywords.map((keyword) => JSON.stringify(keyword)).join(", ")} on ${cost.pins} pins around ${where}`;
  return args.keywords ? `${what}, ${frequency}. Each run costs ${cost.perRun} credits, about ${cost.perMonth} a month, until it is paused. ${args.first_run === "next_slot" ? "The first run waits for its day and hour" : "The first run starts now and is charged now"}.` : `${what} and costs ${cost.perRun} credits.`;
}

async function replies(context: AccountContext, businesses: Business[], items: Array<{ id: string; text?: string }>): Promise<string> {
  const rows = await db.profileReview.findMany({ where: { accountId: context.accountId, reviewName: { in: items.map((item) => item.id) } }, select: { reviewName: true, author: true, stars: true, location: true, draft: true } });
  const lines = items.map((item) => {
    const row = rows.find((candidate) => candidate.reviewName === item.id);
    const business = row && businesses.find((candidate) => candidate.googleLocation === row.location);
    return row && business ? `- to ${row.author} (${row.stars} stars, ${nameOf(business)}): ${JSON.stringify(item.text ?? row.draft ?? "")}` : `- to a review that this key does not see: ${item.id}`;
  });
  return `It publishes on Google, where everyone can read it:\n${lines.join("\n")}`;
}

async function scheduledPost(context: AccountContext, businesses: Business[], args: Arguments): Promise<string> {
  const post = await findPost(context.accountId, String(args.id));
  const targets = Array.isArray(args.profile_ids) ? (args.profile_ids as string[]) : post.profileId ? [post.profileId] : [];
  const where = targets.length ? targets.map((id) => nameOf(businesses.find((business) => business.id === id))).join("; ") : "the only connected business of the account";
  return `It publishes this post on Google at ${where}, on ${args.day ?? post.dia} at ${args.time}, by itself: ${JSON.stringify(post.titulo)} ${JSON.stringify(post.texto)}`;
}

export async function whatItDoes(context: AccountContext, action: AccountAction, args: Arguments): Promise<string> {
  const businesses = await visibleBusinesses(context);
  if (action.name === "approve_review_replies_bulk") return replies(context, businesses, args.items as Array<{ id: string; text?: string }>);
  if (action.name === "publish_review_reply") return replies(context, businesses, [{ id: String(args.id), text: String(args.text) }]);
  if (action.name === "schedule_post") return scheduledPost(context, businesses, args);
  const where = nameOf(businesses.find((business) => (typeof args.profile_id === "string" ? business.id === args.profile_id : business.favorite)) ?? (args.profile_id ? undefined : businesses[0]));
  if (action.name === "run_grid" || action.name === "create_campaign") {
    const measured = measurement(args, where, (args.keywords as string[] | undefined) ?? [String(args.keyword)]);
    if (measured) return measured;
  }
  return [`It runs ${action.name}${"profile_id" in action.input.shape ? ` for ${where}` : ""} with ${JSON.stringify(args)}.`, priceSentences(action.description)].filter(Boolean).join(" ");
}

export const costsCredits = (what: string): boolean => /credit/.test(what.replace(/"(?:[^"\\]|\\.)*"/g, ""));

export async function withBalance(context: AccountContext, what: string): Promise<string> {
  return costsCredits(what) ? `${what} The balance is ${await readBalance(context.accountId)} credits.` : what;
}
