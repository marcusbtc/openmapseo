import "server-only";

import { z } from "zod";

import { gridMetrics, roundMetric } from "@/features/grid/metrics";
import { LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { rowView, storedRanks } from "@/features/grid/store";
import { approveMany, realPublishDeps } from "@/features/reviews/bulk-publish";
import { inboxProfiles } from "@/features/reviews/inbox/inbox-store";
import { db } from "@/platform/db/db";
import { unwrap } from "@/features/account-api/shared";

import { defineAction, type AccountAction } from "../action";
import { AccountApiError, failure } from "../failures";
import { keyOwner } from "../owner";
import { actionByName } from "../tools";
import { keyProfiles } from "../tools/review-tools";
import { gridBrief, SIDE_NAMES } from "./grid-brief";
import { plainText } from "./names";

const base = (name: string): AccountAction => actionByName(name)!;
const shapeOf = (action: AccountAction) => (action.output as z.ZodObject).shape as Record<string, z.ZodType>;

const accountBase = base("get_account");
export const accountBrief = defineAction({
  ...accountBase,
  description: "Account name, this key's scopes, and whether the account is locked until its first purchase, with what to do then. Call it only when a call fails for lack of access.",
  output: z.object({ ...shapeOf(accountBase), actions: z.number().describe("How many tools the key can use.") }),
  async run(context, args) {
    const answer = (await accountBase.run(context, args)) as { actions: unknown[] };
    return { ...answer, actions: answer.actions.length };
  },
});

const gridBase = base("get_grid");
const gridShape = shapeOf(gridBase);
const place = z.object({ name: z.string(), inTop3: z.number(), averageRank: z.number() });
const BRIEF_FIELDS = ["id", "profileId", "profileName", "keyword", "readAt", "size", "spacingKm", "radiusKm", "level", "depth", "solv", "arp", "atrp", "inTop3", "total", "nearbyAverage", "gridCenter"] as const;

const briefOutput = {
  ...Object.fromEntries(BRIEF_FIELDS.map((field) => [field, gridShape[field]!])),
  previous: z.object({ id: z.string(), readAt: z.string(), solv: z.number(), averageRank: z.number(), inTop3: z.number(), total: z.number(), samePins: z.boolean() }).nullable(),
  sides: z.array(z.object({ side: z.enum(SIDE_NAMES), pins: z.number(), inTop3: z.number(), notFound: z.number(), averageRank: z.number(), previousAverageRank: z.number().nullable(), leader: place.nullable() })),
  rivals: z.array(place.extend({ rating: z.number().nullable(), reviews: z.number().nullable(), previousInTop3: z.number().nullable(), pinsAheadOfYou: z.number() })),
  rivalsFound: z.number(),
  rows: z.array(z.string()),
};
const fullOnly = Object.fromEntries(Object.entries(gridShape).filter(([field]) => !(field in briefOutput)).map(([field, schema]) => [field, schema.optional()]));

export async function readGridBrief(accountId: string, id: string) {
  const row = await db.gridReading.findFirst({ where: { id, accountId } });
  const reading = row ? rowView(row) : null;
  if (!row || !reading) throw failure({ ok: false, codigo: "nao_achou" });
  const earlier = await db.gridReading.findFirst({ where: { accountId, profileId: row.profileId, keyword: row.keyword, source: row.source, readAt: { lt: row.readAt } }, orderBy: { readAt: "desc" } });
  return gridBrief(reading, earlier ? rowView(earlier) : null);
}

async function gridIdOf(accountId: string, args: Record<string, unknown>): Promise<string> {
  if (typeof args.id === "string") return args.id;
  if (typeof args.profile_id !== "string") throw new AccountApiError(400, "invalid_params", "Send id, or profile_id with an optional keyword.");
  const readings = await db.gridReading.findMany({ where: { accountId, profileId: args.profile_id, source: "real" }, orderBy: { readAt: "desc" }, select: { id: true, keyword: true } });
  const wanted = typeof args.keyword === "string" ? plainText(args.keyword) : null;
  const reading = readings.find((item) => wanted === null || plainText(item.keyword) === wanted);
  if (reading) return reading.id;
  const measured = [...new Set(readings.map((item) => item.keyword))].join(", ") || "none";
  throw new AccountApiError(404, "no_grid", `No grid for that keyword here. Measured keywords: ${measured}. run_grid measures a new one and spends credits.`);
}

export const gridBriefAction = defineAction({
  ...gridBase,
  description:
    "One rank grid, already read for you: SoLV, average rank, each side of the business (north, south, west, east; a corner pin counts in two sides) with its average rank, the average before and who leads there, the strongest rivals with their pins in the top 3 now and before, and the same keyword's previous reading. An average counts a pin where the business was not found as one past the depth. rows is the map from north to south, each line from west to east, with - where the business was not found. One call explains a rise or a drop; the previous grid needs no second call.",
  input: z.object({
    id: z.string().min(1).max(64).optional().describe("Grid id from list_locations, list_grids or run_grid."),
    profile_id: z.string().min(1).max(200).optional().describe("Instead of id: the location, for its newest grid."),
    keyword: z.string().min(1).max(80).optional().describe("With profile_id: the newest grid of this keyword."),
    detail: z.enum(["summary", "full"]).default("summary").describe("full adds the coordinates of every pin and the rank of every rival at every pin, about 10 times longer. The summary is enough for most questions."),
  }),
  output: z.object({ ...briefOutput, ...fullOnly }),
  async run(context, args) {
    const id = await gridIdOf(context.accountId, args);
    const full = (await gridBase.run(context, { id })) as Record<string, unknown>;
    const brief = await readGridBrief(context.accountId, id);
    const kept = args.detail === "full" ? full : Object.fromEntries(BRIEF_FIELDS.map((field) => [field, full[field]]));
    return { ...kept, nearbyAverage: roundMetric(full.nearbyAverage as number), ...brief };
  },
  async card(context, answer) {
    const { id, previous } = answer as { id: string; previous: unknown };
    return { ...((await gridBase.run(context, { id })) as Record<string, unknown>), previous };
  },
});

async function mapsByProfile(accountId: string) {
  const rows = await db.gridReading.findMany({
    where: { accountId, source: "real" },
    orderBy: { readAt: "desc" },
    take: 2000,
    select: { id: true, profileId: true, keyword: true, level: true, readAt: true, pointsJson: true },
  });
  const byProfile = new Map<string, Map<string, Array<{ gridId: string; readAt: string; solv: number; averageRank: number }>>>();
  for (const row of rows) {
    const keywords = byProfile.get(row.profileId) ?? new Map();
    byProfile.set(row.profileId, keywords);
    const readings = keywords.get(row.keyword) ?? [];
    keywords.set(row.keyword, readings);
    if (readings.length === 2) continue;
    const metrics = gridMetrics(storedRanks(row.pointsJson), LEVEL_DEPTH[storedLevel(row.level)]);
    readings.push({ gridId: row.id, readAt: row.readAt.toISOString(), solv: metrics.solv, averageRank: roundMetric(metrics.atrp) });
  }
  return byProfile;
}

async function unansweredByProfile(accountId: string, allowed: string[] | null) {
  const profiles = await inboxProfiles(accountId, allowed);
  const counts = await db.profileReview.groupBy({ by: ["location"], where: { accountId, googleReply: null, state: { not: "published" } }, _count: true });
  const byLocation = new Map(counts.map((row) => [row.location, row._count]));
  return new Map(profiles.map((profile) => [profile.id, byLocation.get(profile.location) ?? 0]));
}

const locationsBase = base("list_locations");
const locationShape = (shapeOf(locationsBase).locations as z.ZodArray<z.ZodObject>).element;

export const locationsBrief = defineAction({
  ...locationsBase,
  description:
    "Every location in one table: id, city, category, rating, review count, reviews without a reply, health score, and for each keyword the latest rank map with its SoLV and average rank now and in the reading before. Start here for a question about several locations, or to find the id of one. The keywords of a location come with the most followed one first.",
  output: z.object({
    locations: z.array(
      locationShape.extend({
        unansweredReviews: z.number().nullable().describe("Reviews without a reply on Google. null when the location is not connected to Google."),
        maps: z.array(z.object({ keyword: z.string(), gridId: z.string().describe("Pass it to get_grid."), readAt: z.string(), solv: z.number(), averageRank: z.number(), previousReadAt: z.string().nullable(), previousSolv: z.number().nullable(), previousAverageRank: z.number().nullable() })),
      }),
    ),
  }),
  async run(context, args) {
    const allowed = (await keyOwner(context))?.profiles ?? null;
    const [answer, maps, unanswered, campaigns] = await Promise.all([
      locationsBase.run(context, args) as Promise<{ locations: Array<{ id: string } & Record<string, unknown>> }>,
      mapsByProfile(context.accountId),
      unansweredByProfile(context.accountId, allowed),
      db.gridCampaign.findMany({ where: { accountId: context.accountId, active: true }, select: { profileId: true, keywordsJson: true } }),
    ]);
    const followed = new Set(campaigns.flatMap((campaign) => (JSON.parse(campaign.keywordsJson) as string[]).map((keyword) => `${campaign.profileId} ${keyword}`)));
    return {
      locations: answer.locations.map((location) => ({
        ...location,
        unansweredReviews: unanswered.get(location.id) ?? null,
        maps: [...(maps.get(location.id) ?? [])]
          .sort(([one, ones], [other, others]) => Number(followed.has(`${location.id} ${other}`)) - Number(followed.has(`${location.id} ${one}`)) || others.length - ones.length)
          .map(([keyword, [latest, before]]) => ({ keyword, ...latest!, previousReadAt: before?.readAt ?? null, previousSolv: before?.solv ?? null, previousAverageRank: before?.averageRank ?? null })),
      })),
    };
  },
});

const reviewsBase = base("list_reviews");

function withoutAllProfiles(input: z.ZodObject): z.ZodObject {
  const { all_profiles: _, ...fields } = input.shape as Record<string, z.ZodType>;
  return z.object(Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.description ? field.describe(field.description.replace(/ (With|Implies) all_profiles\./, "")) : field])));
}

export const reviewsBrief = defineAction({
  ...reviewsBase,
  description: "Reviews with the reply draft and its phase, newest first, each with its profile. Without profile_id it lists every location. For the reviews that wait for a reply, send unanswered=true. needsSync=true means the list was never fetched from Google: call sync_reviews with all_profiles=true.",
  input: withoutAllProfiles(reviewsBase.input).extend({ max_stars: z.coerce.number().int().min(1).max(5).optional().describe("Only reviews with at most this rating, such as 2 for the bad ones.") }),
  output: reviewsBase.output as z.ZodObject,
  async run(context, args) {
    const { max_stars: most, ...rest } = args;
    if (typeof most !== "number") return (await reviewsBase.run(context, { ...rest, all_profiles: true })) as Record<string, unknown>;
    const least = typeof rest.min_stars === "number" ? rest.min_stars : 1;
    const answers = await Promise.all(Array.from({ length: Math.max(0, most - least + 1) }, (_, step) => reviewsBase.run(context, { ...rest, stars: least + step, offset: 0, all_profiles: true }))) as Array<{ total: number; reviews: Array<{ createdAt: string }> }>;
    const reviews = answers.flatMap((answer) => answer.reviews).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { total: answers.reduce((sum, answer) => sum + answer.total, 0), reviews: reviews.slice(0, Number(args.limit)) };
  },
});

const SKIPPED: Record<string, string> = {
  fase: "This review has no draft. Send text with the reply to publish.",
  respondida: "This review already has a reply on Google.",
  ja_publicada: "This reply is already published.",
  nao_encontrada: "No review with this id in the connected profiles. Take the id from list_reviews.",
};

const approveBase = base("approve_review_replies_bulk");
export const approveBrief = defineAction({
  ...approveBase,
  description:
    "Publish replies to reviews on Google, each to its own profile. Send text with the reply you wrote: no draft and no credits are needed. Leave text out to publish the draft the review already has. A review that already has a reply is skipped, so a repeated call cannot post twice. Free. Changes what the public sees on Google.",
  output: approveBase.output as z.ZodObject,
  async run(context, args) {
    const items = (args.items as Array<{ id: string; text?: string }>).map((item) => ({ id: item.id, text: item.text ?? null }));
    const done = unwrap(await approveMany(context.accountId, await keyProfiles(context, undefined), items, { ...realPublishDeps(), ownText: true }));
    const results = done.results.map((item) => ({ id: item.id, status: item.status, text: item.text, error: item.code ? { code: item.code, message: item.message ?? SKIPPED[item.code] ?? null } : null }));
    return { published: done.published, failed: done.failed, skipped: done.skipped, queued: done.queued, results };
  },
});

const movementsBase = base("list_credit_movements");
export const movementsBrief = defineAction({
  ...movementsBase,
  description: `${movementsBase.description} spentByItem sums the credits that left, by what they paid for, over the movements in this answer.`,
  output: (movementsBase.output as z.ZodObject).extend({ spent: z.number(), spentByItem: z.array(z.object({ item: z.string(), credits: z.number(), times: z.number() })) }),
  async run(context, args) {
    const answer = (await movementsBase.run(context, args)) as { movements: Array<{ item: string; credits: number }> };
    const sums = new Map<string, { item: string; credits: number; times: number }>();
    for (const { item, credits } of answer.movements) {
      if (credits >= 0) continue;
      const sum = sums.get(item) ?? { item, credits: 0, times: 0 };
      sums.set(item, { item, credits: sum.credits - credits, times: sum.times + 1 });
    }
    const spentByItem = [...sums.values()].sort((a, b) => b.credits - a.credits);
    return { ...answer, spent: spentByItem.reduce((sum, item) => sum + item.credits, 0), spentByItem };
  },
});

export const BRIEF_ACTIONS: AccountAction[] = [accountBrief, gridBriefAction, locationsBrief, reviewsBrief, approveBrief, movementsBrief];
