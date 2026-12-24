import "server-only";

import { readReadingJson } from "@/features/competitors/model";
import { readingShapeKey, storedPoints } from "@/features/grid/store";
import { readDays } from "@/features/insights/history-store";
import { db } from "@/platform/db/db";
import { dayPlus } from "@/platform/google-business/performance-api";

import { isLow, keywordMaps, performanceOf, rivalLines, WINDOW_DAYS, type KeywordMap, type Performance, type ReviewSummary, type Rivals } from "./dashboard-model";

const DAY = 86_400_000;
const GRIDS_READ = 40;
const REVIEWS_SHOWN = 3;
const RIVAL_READINGS_TO_TRY = 3;
const DAYS_READ = WINDOW_DAYS * 2 + 7;

export type DashboardBusiness = { id: string; googleLocation: string | null };
export type Dashboard = { maps: KeywordMap[]; performance: Performance | null; reviews: ReviewSummary | null; rivals: Rivals | null };

async function readMaps(accountId: string, profileId: string): Promise<KeywordMap[]> {
  const rows = await db.gridReading.findMany({
    where: { accountId, profileId, source: "real" },
    orderBy: { readAt: "desc" },
    take: GRIDS_READ,
    select: { id: true, keyword: true, size: true, level: true, pinsJson: true, spacingMeters: true, nearAverage: true, readAt: true, pointsJson: true },
  });
  return keywordMaps(rows.map((row) => ({ id: row.id, keyword: row.keyword, size: row.size, level: row.level, shape: readingShapeKey(row), nearAverage: row.nearAverage, readAt: row.readAt, points: storedPoints(row.pointsJson) })));
}

async function readPerformance(accountId: string, location: string): Promise<Performance | null> {
  const latest = await db.insightsDay.findFirst({ where: { accountId, location }, orderBy: { day: "desc" }, select: { day: true } });
  return latest ? performanceOf(await readDays(accountId, location, dayPlus(latest.day, -DAYS_READ), latest.day)) : null;
}

async function readReviews(accountId: string, location: string, now: Date): Promise<ReviewSummary | null> {
  const where = { accountId, location };
  const unanswered = { ...where, googleReply: null, state: { not: "published" } };
  const select = { id: true, author: true, stars: true, text: true, reviewedAt: true, googleReply: true, state: true } as const;
  const [byStars, last30Days, waitingRows, latestRows] = await Promise.all([
    db.profileReview.groupBy({ by: ["stars"], where: unanswered, _count: { _all: true } }),
    db.profileReview.count({ where: { ...where, reviewedAt: { gte: new Date(now.getTime() - 30 * DAY) } } }),
    db.profileReview.findMany({ where: unanswered, orderBy: { reviewedAt: "desc" }, take: REVIEWS_SHOWN, select }),
    db.profileReview.findMany({ where, orderBy: { reviewedAt: "desc" }, take: REVIEWS_SHOWN, select }),
  ]);
  if (!latestRows.length) return null;
  const count = (keep: (stars: number) => boolean) => byStars.filter((group) => keep(group.stars)).reduce((total, group) => total + group._count._all, 0);
  const rows = waitingRows.length ? waitingRows : latestRows;
  return {
    waiting: count(() => true),
    low: count(isLow),
    last30Days,
    lines: rows.map(({ googleReply, state, ...line }) => ({ ...line, answered: googleReply !== null || state === "published" })),
  };
}

async function readRivals(accountId: string, profileId: string): Promise<Rivals | null> {
  const rows = await db.competitorReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: RIVAL_READINGS_TO_TRY, select: { dataJson: true } });
  for (const row of rows) {
    const reading = readReadingJson(row.dataJson);
    if (reading?.competitors.length) return rivalLines(reading);
  }
  return null;
}

export async function readDashboard(accountId: string, business: DashboardBusiness, now: Date): Promise<Dashboard> {
  const location = business.googleLocation;
  const [maps, performance, reviews, rivals] = await Promise.all([
    readMaps(accountId, business.id),
    location ? readPerformance(accountId, location) : null,
    location ? readReviews(accountId, location, now) : null,
    readRivals(accountId, business.id),
  ]);
  return { maps, performance, reviews, rivals };
}
