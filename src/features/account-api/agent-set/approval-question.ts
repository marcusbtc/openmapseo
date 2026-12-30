import "server-only";

import { campaignCost, CAMPAIGN_FREQUENCIES, storedKeywords } from "@/features/campaigns/model";
import { readBalance } from "@/features/gbp/balance";
import { quote, type PriceItem } from "@/features/gbp/prices";
import { DEFAULT_LEVEL, gridShape, type GridLevel } from "@/features/grid/model";
import { db } from "@/platform/db/db";

import type { AccountAction, AccountContext } from "../action";
import { keyOwner } from "../owner";
import { findPost } from "../tools/calendar-post";

type Arguments = Record<string, unknown>;
type Business = { id: string; name: string; city: string | null; googleLocation: string | null; favorite: boolean };

const HIDDEN_DETAILS = new Set(["profile_id", "idempotency_key"]);
const SECRETS = new Set(["token", "client_secret"]);

const nameOf = (business: Business | undefined) => (business ? [business.name, business.city].filter(Boolean).join(", ") : "a business that this key does not see");
const priceSentences = (description: string) => description.split(/(?<=[.;])\s+/).filter((sentence) => /credit/i.test(sentence) && !/get_credits/.test(sentence)).join(" ");

async function visibleBusinesses(context: AccountContext): Promise<Business[]> {
  const visible = (await keyOwner(context))?.profiles;
  return db.googleProfile.findMany({
    where: { accountId: context.accountId, active: true, ...(visible ? { id: { in: visible } } : {}) },
    select: { id: true, name: true, city: true, googleLocation: true, favorite: true },
  });
}

export type ShownReply = { author: string | null; stars: number | null; business: string | null; text: string };
export type Act = "spend" | "publish" | "delete" | "change";
export type Shown =
  | { kind: "measure"; keywords: string[]; pins: number; business: string; credits: number }
  | { kind: "campaign"; keywords: string[]; pins: number; business: string; credits: number; monthly: number; frequency: string; startsNow: boolean }
  | { kind: "replies"; replies: ShownReply[] }
  | { kind: "post"; business: string | null; day: string; time: string; title: string; text: string }
  | { kind: "other"; tool: string; act: Act; business: string | null; about: string | null; credits: number | null; price: string; details: Array<[string, string]> };

export type Asked = { text: string; shown: Shown };

function measurement(args: Arguments, business: string, keywords: string[]): Asked | null {
  const shape = gridShape({ size: args.size ?? 7, pins: args.pins, spacingKm: args.spacing_km });
  if (!shape) return null;
  const frequency = CAMPAIGN_FREQUENCIES.find((item) => item === args.frequency) ?? "weekly";
  const cost = campaignCost({ size: shape.size, pins: shape.pins, level: (args.level as GridLevel | undefined) ?? DEFAULT_LEVEL }, keywords.length, frequency);
  const what = `It measures ${keywords.map((keyword) => JSON.stringify(keyword)).join(", ")} on ${cost.pins} pins around ${business}`;
  const base = { keywords, pins: cost.pins, business, credits: cost.perRun };
  if (!args.keywords) return { text: `${what} and costs ${cost.perRun} credits.`, shown: { kind: "measure", ...base } };
  const startsNow = args.first_run !== "next_slot";
  return {
    text: `${what}, ${frequency}. Each run costs ${cost.perRun} credits, about ${cost.perMonth} a month, until it is paused. ${startsNow ? "The first run starts now and is charged now" : "The first run waits for its day and hour"}.`,
    shown: { kind: "campaign", ...base, monthly: cost.perMonth, frequency, startsNow },
  };
}

async function replies(context: AccountContext, businesses: Business[], items: Array<{ id: string; text?: string }>): Promise<Asked> {
  const rows = await db.profileReview.findMany({ where: { accountId: context.accountId, reviewName: { in: items.map((item) => item.id) } }, select: { reviewName: true, author: true, stars: true, location: true, draft: true } });
  const found = items.map((item) => {
    const row = rows.find((candidate) => candidate.reviewName === item.id);
    const business = row && businesses.find((candidate) => candidate.googleLocation === row.location);
    return row && business
      ? { line: `- to ${row.author} (${row.stars} stars, ${nameOf(business)}): ${JSON.stringify(item.text ?? row.draft ?? "")}`, reply: { author: row.author, stars: row.stars, business: nameOf(business), text: item.text ?? row.draft ?? "" } }
      : { line: `- to a review that this key does not see: ${item.id}`, reply: { author: null, stars: null, business: null, text: item.text ?? "" } };
  });
  return { text: `It publishes on Google, where everyone can read it:\n${found.map(({ line }) => line).join("\n")}`, shown: { kind: "replies", replies: found.map(({ reply }) => reply) } };
}

async function scheduledPost(context: AccountContext, businesses: Business[], args: Arguments): Promise<Asked> {
  const post = await findPost(context.accountId, String(args.id));
  const targets = Array.isArray(args.profile_ids) ? (args.profile_ids as string[]) : post.profileId ? [post.profileId] : [];
  const business = targets.length ? targets.map((id) => nameOf(businesses.find((item) => item.id === id))).join("; ") : null;
  const day = String(args.day ?? post.dia);
  return {
    text: `It publishes this post on Google at ${business ?? "the only connected business of the account"}, on ${day} at ${args.time}, by itself: ${JSON.stringify(post.titulo)} ${JSON.stringify(post.texto)}`,
    shown: { kind: "post", business, day, time: String(args.time), title: post.titulo, text: post.texto },
  };
}

const FIXED_PRICES: Record<string, PriceItem> = {
  run_health: "saude",
  run_competitors: "concorrentes",
  run_citations: "citacoes",
  run_lead_search: "leads",
  run_keyword_gap: "lacunaPalavras",
  run_question_search: "questionSearch",
  find_business: "businessSearch",
  get_keyword_volume: "palavrasVolume",
  add_keyword_list_volume: "palavrasVolume",
  research_ai_prompts: "rascunhoIaNossa",
  draft_review_reply: "rascunhoIaNossa",
  run_profile_recommendations: "rascunhoIaNossa",
  suggest_keywords_ai: "rascunhoIaNossa",
  generate_post_image: "postImage",
};

export function fixedPrice(tool: string, args: Arguments): number | null {
  if (tool === "run_rankings") return Array.isArray(args.keywords) && args.keywords.length ? quote("posicaoOrganica", args.keywords.length) : null;
  const item = FIXED_PRICES[tool];
  return item ? quote(item) : null;
}

const highestPrice = (tool: string, args: Arguments) => (tool === "research_keywords" ? quote(args.more ? "moreKeywords" : "palavrasLocal") : fixedPrice(tool, args));

const PUBLISHES = new Set(["publish_google_post", "save_google_listing", "send_google_services", "update_profile_fields", "write_business_description", "restore_profile_change", "set_review_auto_reply", "schedule_post"]);

function actOf(tool: string, price: string): Act {
  if (PUBLISHES.has(tool)) return "publish";
  if (/^(delete|remove|revoke|disconnect)_/.test(tool)) return "delete";
  return price ? "spend" : "change";
}

async function nameOfItem({ accountId }: AccountContext, tool: string, id: unknown): Promise<string | null> {
  if (typeof id !== "string") return null;
  const where = { id, accountId };
  if (/_campaign(_now)?$/.test(tool)) {
    const campaign = await db.gridCampaign.findFirst({ where, select: { keywordsJson: true } });
    return campaign && storedKeywords(campaign.keywordsJson).join(", ");
  }
  if (tool.endsWith("_client")) return (await db.agencyClient.findFirst({ where, select: { name: true } }))?.name ?? null;
  if (tool.includes("keyword_list")) return (await db.keywordList.findFirst({ where, select: { name: true } }))?.name ?? null;
  if (tool.endsWith("_team_member")) return (await db.user.findFirst({ where, select: { email: true } }))?.email ?? null;
  if (tool === "delete_post") return (await findPost(accountId, id).catch(() => null))?.titulo ?? null;
  return null;
}

const written = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

async function otherCall(context: AccountContext, action: AccountAction, args: Arguments, business: string | null): Promise<Asked> {
  const credits = highestPrice(action.name, args);
  const price = priceSentences(action.description) || (credits ? `Costs up to ${credits} credits.` : "");
  const about = await nameOfItem(context, action.name, args.id);
  const details = Object.entries(args).filter(([name, value]) => value !== undefined && !HIDDEN_DETAILS.has(name)).map(([name, value]): [string, string] => [name, SECRETS.has(name) ? "•••" : written(value)]);
  const what = `It runs ${action.name}${business ? ` for ${business}` : ""}${about ? ` on ${JSON.stringify(about)}` : ""} with ${JSON.stringify(Object.fromEntries(details))}.`;
  return { text: [what, price].filter(Boolean).join(" "), shown: { kind: "other", tool: action.name, act: actOf(action.name, price), business, about, credits, price, details } };
}

export async function whatItDoes(context: AccountContext, action: AccountAction, args: Arguments): Promise<Asked> {
  const businesses = await visibleBusinesses(context);
  if (action.name === "approve_review_replies_bulk") return replies(context, businesses, args.items as Array<{ id: string; text?: string }>);
  if (action.name === "publish_review_reply") return replies(context, businesses, [{ id: String(args.id), text: String(args.text) }]);
  if (action.name === "schedule_post") return scheduledPost(context, businesses, args);
  const where = nameOf(businesses.find((business) => (typeof args.profile_id === "string" ? business.id === args.profile_id : business.favorite)) ?? (args.profile_id ? undefined : businesses[0]));
  if (action.name === "run_grid" || action.name === "create_campaign") {
    const measured = measurement(args, where, (args.keywords as string[] | undefined) ?? [String(args.keyword)]);
    if (measured) return measured;
  }
  return otherCall(context, action, args, "profile_id" in action.input.shape ? where : null);
}

export function costOnce({ shown }: Asked): number | null {
  if (shown.kind === "measure") return shown.credits;
  return shown.kind === "other" && shown.act === "spend" ? shown.credits : null;
}

export const costsCredits = (what: string): boolean => /credit/.test(what.replace(/"(?:[^"\\]|\\.)*"/g, ""));

export function creditsNow(shown: Shown): number {
  if (shown.kind === "measure" || (shown.kind === "campaign" && shown.startsNow)) return shown.credits;
  return shown.kind === "other" ? (shown.credits ?? 0) : 0;
}

export async function withBalance(context: AccountContext, { text, shown }: Asked): Promise<string> {
  if (!costsCredits(text)) return text;
  const balance = await readBalance(context.accountId);
  return `${text} The balance is ${balance} credits${creditsNow(shown) > balance ? ", which is not enough" : ""}.`;
}
