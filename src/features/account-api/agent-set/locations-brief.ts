import "server-only";

import { z } from "zod";

import { gridMetrics, roundMetric } from "@/features/grid/metrics";
import { LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { storedRanks } from "@/features/grid/store";
import { inboxProfiles } from "@/features/reviews/inbox/inbox-store";
import { db } from "@/platform/db/db";

import { defineAction } from "../action";
import { keyOwner } from "../owner";
import { actionByName } from "../tools";
import { plainText } from "./names";

const STARS = [1, 2, 3, 4, 5] as const;
const PAGE = 25;
const SORTS = ["main", "name", "rating", "health", "unanswered", "unanswered_1_star"] as const;

type Location = { id: string; name: string; city: string | null; rating: number | null; healthScore: number | null };
type Unanswered = Map<string, number[]>;
type Sort = (typeof SORTS)[number];
type Measured = { gridId: string; readAt: string; size: number; spacingKm: number; level: string; solv: number; averageRank: number };

async function mapsByProfile(accountId: string, profileIds: string[]) {
  const rows = await db.gridReading.findMany({
    where: { accountId, source: "real", profileId: { in: profileIds } },
    orderBy: { readAt: "desc" },
    take: 2000,
    select: { id: true, profileId: true, keyword: true, level: true, size: true, spacingMeters: true, readAt: true, pointsJson: true },
  });
  const byProfile = new Map<string, Map<string, Measured[]>>();
  for (const row of rows) {
    const keywords = byProfile.get(row.profileId) ?? new Map<string, Measured[]>();
    byProfile.set(row.profileId, keywords);
    const readings = keywords.get(row.keyword) ?? [];
    keywords.set(row.keyword, readings);
    if (readings.length === 2) continue;
    const level = storedLevel(row.level);
    const metrics = gridMetrics(storedRanks(row.pointsJson), LEVEL_DEPTH[level]);
    readings.push({ gridId: row.id, readAt: row.readAt.toISOString(), size: row.size, spacingKm: (row.spacingMeters ?? 1000) / 1000, level, solv: metrics.solv, averageRank: roundMetric(metrics.atrp) });
  }
  return byProfile;
}

async function unansweredByProfile(accountId: string, allowed: string[] | null): Promise<Unanswered> {
  const profiles = await inboxProfiles(accountId, allowed);
  const counts = await db.profileReview.groupBy({ by: ["location", "stars"], where: { accountId, googleReply: null, state: { not: "published" } }, _count: true });
  const countOf = new Map(counts.map((row) => [`${row.location} ${row.stars}`, row._count]));
  return new Map(profiles.map((profile) => [profile.id, STARS.map((stars) => countOf.get(`${profile.location} ${stars}`) ?? 0)]));
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function inOrder(locations: Location[], sort: Sort, unanswered: Unanswered): Location[] {
  if (sort === "main") return locations;
  if (sort === "name") return [...locations].sort((a, b) => a.name.localeCompare(b.name));
  const worstFirst: Record<Exclude<Sort, "main" | "name">, (location: Location) => number> = {
    rating: ({ rating }) => rating ?? Infinity,
    health: ({ healthScore }) => healthScore ?? Infinity,
    unanswered: ({ id }) => -sum(unanswered.get(id) ?? []),
    unanswered_1_star: ({ id }) => -(unanswered.get(id)?.[0] ?? 0),
  };
  return [...locations].sort((a, b) => worstFirst[sort](a) - worstFirst[sort](b) || 0);
}

function matches(location: Location, query: unknown): boolean {
  if (typeof query !== "string") return true;
  const place = plainText(`${location.name} ${location.city ?? ""}`);
  return plainText(query).split(/[\s,]+/).every((word) => place.includes(word));
}

const locationsBase = actionByName("list_locations")!;
const locationShape = ((locationsBase.output as z.ZodObject).shape.locations as z.ZodArray<z.ZodObject>).element;
const map = z.object({
  keyword: z.string(), gridId: z.string().describe("Pass it to get_grid."), readAt: z.string(), size: z.number(), spacingKm: z.number(), level: z.string(), solv: z.number(), averageRank: z.number(),
  previousReadAt: z.string().nullable(), previousSolv: z.number().nullable(), previousAverageRank: z.number().nullable(),
});

export const locationsBrief = defineAction({
  ...locationsBase,
  description:
    `The locations of the account, ${PAGE} at a time: id, city, category, rating, review count, reviews without a reply in total and by stars, health score, and for each keyword the latest rank map with its size, spacing, level, SoLV and average rank now and in the reading before. Start here for a question about several locations, or to find one. With many locations send query with the name or the city, or sort to get the worst ones first. total says how many match. The keywords of a location come with the most followed one first.`,
  input: z.object({
    query: z.string().min(1).max(200).optional().describe("Words of the name or the city, such as centro curitiba."),
    sort: z.enum(SORTS).default("main").describe("main puts the main location first. rating and health put the lowest first. unanswered and unanswered_1_star put the location with the most reviews without a reply first."),
    limit: z.coerce.number().int().min(1).max(200).default(PAGE),
    offset: z.coerce.number().int().min(0).default(0),
  }),
  output: z.object({
    total: z.number().describe("Locations that match, also the ones after this page."),
    locations: z.array(
      locationShape.extend({
        unansweredReviews: z.number().nullable().describe("Reviews without a reply on Google. null when the location is not connected to Google."),
        unansweredByStars: z.array(z.number()).nullable().describe("The same reviews by rating: 1, 2, 3, 4 and 5 stars."),
        maps: z.array(map),
      }),
    ),
  }),
  async run(context, args) {
    const { accountId } = context;
    const allowed = (await keyOwner(context))?.profiles ?? null;
    const [answer, unanswered] = await Promise.all([locationsBase.run(context, {}) as Promise<{ locations: Location[] }>, unansweredByProfile(accountId, allowed)]);
    const found = inOrder(answer.locations.filter((location) => matches(location, args.query)), args.sort as Sort, unanswered);
    const page = found.slice(Number(args.offset), Number(args.offset) + Number(args.limit));
    const ids = page.map((location) => location.id);
    const [maps, campaigns] = await Promise.all([mapsByProfile(accountId, ids), db.gridCampaign.findMany({ where: { accountId, active: true, profileId: { in: ids } }, select: { profileId: true, keywordsJson: true } })]);
    const followed = new Set(campaigns.flatMap((campaign) => (JSON.parse(campaign.keywordsJson) as string[]).map((keyword) => `${campaign.profileId} ${keyword}`)));
    return {
      total: found.length,
      locations: page.map((location) => ({
        ...location,
        unansweredReviews: unanswered.has(location.id) ? sum(unanswered.get(location.id)!) : null,
        unansweredByStars: unanswered.get(location.id) ?? null,
        maps: [...(maps.get(location.id) ?? [])]
          .sort(([one, ones], [other, others]) => Number(followed.has(`${location.id} ${other}`)) - Number(followed.has(`${location.id} ${one}`)) || others.length - ones.length)
          .map(([keyword, [latest, before]]) => ({ keyword, ...latest!, previousReadAt: before?.readAt ?? null, previousSolv: before?.solv ?? null, previousAverageRank: before?.averageRank ?? null })),
      })),
    };
  },
});
