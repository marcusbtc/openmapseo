import "server-only";

import { movementItemName, movementTypeName } from "@/features/account-api/price-names";
import { gridMetrics, roundMetric } from "@/features/grid/metrics";
import { LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { storedRanks } from "@/features/grid/store";
import { db } from "@/platform/db/db";
import { toCsv, type CsvValue } from "@/platform/csv";

export const FEED_TABLES = ["grids", "campaign-runs", "reviews-daily", "insights-daily", "health", "credits"] as const;
export type FeedTable = (typeof FEED_TABLES)[number];

export const FEED_DAYS = 400;
const MAX_ROWS = 10_000;

export type FeedRows = { columns: readonly string[]; rows: CsvValue[][] };

export function isFeedTable(v: unknown): v is FeedTable {
  return typeof v === "string" && (FEED_TABLES as readonly string[]).includes(v);
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const since = () => new Date(Date.now() - FEED_DAYS * 86_400_000);
const locationKey = (location: string | null | undefined) => location?.match(/locations\/[\w-]+$/)?.[0] ?? location ?? "";

async function profileNames(accountId: string): Promise<{ byId: Map<string, string>; byLocation: Map<string, { id: string; name: string }> }> {
  const profiles = await db.googleProfile.findMany({ where: { accountId }, select: { id: true, name: true, googleLocation: true } });
  return {
    byId: new Map(profiles.map((p) => [p.id, p.name])),
    byLocation: new Map(profiles.filter((p) => p.googleLocation).map((p) => [locationKey(p.googleLocation), { id: p.id, name: p.name }])),
  };
}

function metricsOf(pointsJson: string, level: string) {
  const m = gridMetrics(storedRanks(pointsJson), LEVEL_DEPTH[storedLevel(level)]);
  return { points: m.total, found: m.found, inTop3: m.inTop3, arp: m.arp === null ? null : roundMetric(m.arp), atrp: roundMetric(m.atrp), solv: m.solv };
}

async function grids(accountId: string): Promise<FeedRows> {
  const [names, rows] = await Promise.all([
    profileNames(accountId),
    db.gridReading.findMany({ where: { accountId, readAt: { gte: since() } }, orderBy: { readAt: "asc" }, take: MAX_ROWS, select: { id: true, profileId: true, keyword: true, size: true, level: true, source: true, pointsJson: true, credits: true, readAt: true } }),
  ]);
  return {
    columns: ["grid_id", "date", "read_at", "profile_id", "profile", "keyword", "grid_size", "level", "source", "points", "found", "in_top3", "arp", "atrp", "solv_percent", "credits"],
    rows: rows.map((r) => {
      const m = metricsOf(r.pointsJson, r.level);
      return [r.id, day(r.readAt), r.readAt.toISOString(), r.profileId, names.byId.get(r.profileId) ?? "", r.keyword, r.size, storedLevel(r.level), r.source, m.points, m.found, m.inTop3, m.arp, m.atrp, m.solv, r.credits];
    }),
  };
}

async function campaignRuns(accountId: string): Promise<FeedRows> {
  const [names, runs] = await Promise.all([
    profileNames(accountId),
    db.gridCampaignRun.findMany({ where: { accountId, slotAt: { gte: since() } }, orderBy: { slotAt: "asc" }, take: MAX_ROWS, select: { id: true, campaignId: true, keyword: true, slotAt: true, status: true, credits: true, finishedAt: true, gridReadingId: true, campaign: { select: { profileId: true } } } }),
  ]);
  const ids = runs.flatMap((r) => (r.gridReadingId ? [r.gridReadingId] : []));
  const readings = ids.length ? await db.gridReading.findMany({ where: { accountId, id: { in: ids } }, select: { id: true, pointsJson: true, level: true } }) : [];
  const byId = new Map(readings.map((r) => [r.id, metricsOf(r.pointsJson, r.level)]));
  return {
    columns: ["run_id", "campaign_id", "date", "slot_at", "profile_id", "profile", "keyword", "status", "finished_at", "grid_id", "arp", "atrp", "solv_percent", "credits"],
    rows: runs.map((r) => {
      const m = r.gridReadingId ? byId.get(r.gridReadingId) : undefined;
      return [r.id, r.campaignId, day(r.slotAt), r.slotAt.toISOString(), r.campaign.profileId, names.byId.get(r.campaign.profileId) ?? "", r.keyword, r.status, r.finishedAt?.toISOString() ?? null, r.gridReadingId, m?.arp ?? null, m?.atrp ?? null, m?.solv ?? null, r.credits];
    }),
  };
}

async function reviewsDaily(accountId: string): Promise<FeedRows> {
  const [names, reviews] = await Promise.all([profileNames(accountId), db.profileReview.findMany({ where: { accountId }, orderBy: { reviewedAt: "asc" }, select: { location: true, stars: true, reviewedAt: true, googleReply: true } })]);
  const days = new Map<string, { location: string; date: string; count: number; stars: number; replied: number }>();
  const totals = new Map<string, { count: number; stars: number }>();
  const out: CsvValue[][] = [];
  for (const r of reviews) {
    const key = `${locationKey(r.location)}|${day(r.reviewedAt)}`;
    const current = days.get(key) ?? { location: locationKey(r.location), date: day(r.reviewedAt), count: 0, stars: 0, replied: 0 };
    current.count += 1;
    current.stars += r.stars;
    if (r.googleReply) current.replied += 1;
    days.set(key, current);
  }
  const start = day(since());
  for (const d of days.values()) {
    const total = totals.get(d.location) ?? { count: 0, stars: 0 };
    total.count += d.count;
    total.stars += d.stars;
    totals.set(d.location, total);
    if (d.date < start) continue;
    const profile = names.byLocation.get(d.location);
    out.push([d.date, profile?.id ?? "", profile?.name ?? d.location, d.count, Math.round((d.stars / d.count) * 100) / 100, d.replied, total.count, Math.round((total.stars / total.count) * 100) / 100]);
  }
  return { columns: ["date", "profile_id", "profile", "new_reviews", "average_rating_that_day", "replied", "reviews_to_date", "average_rating_to_date"], rows: out.slice(-MAX_ROWS) };
}

async function insightsDaily(accountId: string): Promise<FeedRows> {
  const [names, rows] = await Promise.all([profileNames(accountId), db.insightsDay.findMany({ where: { accountId, day: { gte: day(since()) } }, orderBy: [{ day: "asc" }, { location: "asc" }], take: MAX_ROWS })]);
  return {
    columns: ["date", "profile_id", "profile", "views", "search_mobile", "search_desktop", "maps_mobile", "maps_desktop", "calls", "directions", "website_clicks", "messages", "bookings"],
    rows: rows.map((r) => {
      const profile = names.byLocation.get(locationKey(r.location));
      return [r.day, profile?.id ?? "", profile?.name ?? r.location, r.searchMobile + r.searchDesktop + r.mapsMobile + r.mapsDesktop, r.searchMobile, r.searchDesktop, r.mapsMobile, r.mapsDesktop, r.calls, r.directions, r.website, r.messages, r.bookings];
    }),
  };
}

async function health(accountId: string): Promise<FeedRows> {
  const [names, rows] = await Promise.all([profileNames(accountId), db.healthReading.findMany({ where: { accountId, readAt: { gte: since() } }, orderBy: { readAt: "asc" }, take: MAX_ROWS, select: { profileId: true, score: true, missing: true, partial: true, readAt: true, credits: true } })]);
  return {
    columns: ["date", "read_at", "profile_id", "profile", "score", "missing_items", "partial_items", "credits"],
    rows: rows.map((r) => [day(r.readAt), r.readAt.toISOString(), r.profileId, names.byId.get(r.profileId) ?? "", r.score, r.missing, r.partial, r.credits]),
  };
}

async function credits(accountId: string): Promise<FeedRows> {
  const rows = await db.creditMovement.findMany({ where: { accountId, createdAt: { gte: since() } }, orderBy: { createdAt: "asc" }, take: MAX_ROWS, select: { type: true, item: true, credits: true, balanceAfter: true, createdAt: true } });
  return {
    columns: ["date", "created_at", "type", "item", "credits", "balance_after"],
    rows: rows.map((r) => [day(r.createdAt), r.createdAt.toISOString(), movementTypeName(r.type), movementItemName(r.type, r.item), r.credits, r.balanceAfter]),
  };
}

const READERS: Record<FeedTable, (accountId: string) => Promise<FeedRows>> = {
  grids,
  "campaign-runs": campaignRuns,
  "reviews-daily": reviewsDaily,
  "insights-daily": insightsDaily,
  health,
  credits,
};

export function feedRows(accountId: string, table: FeedTable): Promise<FeedRows> {
  return READERS[table](accountId);
}

export function feedCsv(rows: FeedRows): string {
  return toCsv(rows.columns, rows.rows);
}

export function feedJson(table: FeedTable, rows: FeedRows): { table: FeedTable; columns: readonly string[]; rows: Array<Record<string, CsvValue>> } {
  return { table, columns: rows.columns, rows: rows.rows.map((r) => Object.fromEntries(rows.columns.map((c, i) => [c, r[i] ?? null]))) };
}
