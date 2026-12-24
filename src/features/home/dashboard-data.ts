import "server-only";

import { keywordSchedules } from "@/features/campaigns/store";
import { storedGridCenter } from "@/features/grid/grid-center";
import type { Center } from "@/features/grid/lattice";
import { storedSpacing } from "@/features/grid/model";
import { previewPlace, readingShapeKey, storedPoints } from "@/features/grid/store";
import { chartReadings } from "@/features/health/history";
import { readDays } from "@/features/insights/history-store";
import { keywordSuggestions } from "@/features/keyword-suggestions/store";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/platform/db/db";
import { dayPlus } from "@/platform/google-business/performance-api";

import { healthTrend, keywordKey, keywordMaps, performanceOf, WINDOW_DAYS, type HealthTrend, type KeywordMap, type Performance, type StoredGrid, type WaitingReviews } from "./dashboard-model";

const GRIDS_READ = 40;
const PROFILES_AT_ONCE = 500;
const READINGS_AT_ONCE = 200;
const DAYS_READ = WINDOW_DAYS * 2 + 7;

export type DashboardBusiness = { id: string; googleLocation: string | null };
export type FirstReading = { keyword: string; center: Center | null };
export type Dashboard = {
  maps: KeywordMap[];
  firstReading: FirstReading | null;
  scheduled: ReadonlySet<string>;
  performance: Performance | null;
  health: HealthTrend | null;
  reviews: WaitingReviews | null;
};

const GRID_ROW = { id: true, keyword: true, size: true, level: true, pinsJson: true, spacingMeters: true, latitude: true, longitude: true, centerLatitude: true, centerLongitude: true, readAt: true, pointsJson: true } as const satisfies Prisma.GridReadingSelect;

function storedGrid(row: Prisma.GridReadingGetPayload<{ select: typeof GRID_ROW }>): StoredGrid {
  const business = row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude };
  return {
    id: row.id,
    keyword: row.keyword,
    size: row.size,
    level: row.level,
    shape: readingShapeKey(row),
    spacing: storedSpacing(row.spacingMeters),
    center: storedGridCenter(row) ?? business,
    business,
    readAt: row.readAt,
    points: storedPoints(row.pointsJson),
  };
}

export async function readMaps(accountId: string, profileId: string): Promise<KeywordMap[]> {
  const rows = await db.gridReading.findMany({ where: { accountId, profileId, source: "real" }, orderBy: { readAt: "desc" }, take: GRIDS_READ, select: GRID_ROW });
  return keywordMaps(rows.map(storedGrid));
}

export type LatestReading = { profileId: string; readAt: Date };

export async function latestReadings(accountId: string, profileIds: readonly string[]): Promise<LatestReading[]> {
  const found: LatestReading[] = [];
  for (let from = 0; from < profileIds.length; from += PROFILES_AT_ONCE) {
    const batch = profileIds.slice(from, from + PROFILES_AT_ONCE);
    const rows = await db.gridReading.groupBy({ by: ["profileId"], where: { accountId, source: "real", profileId: { in: batch } }, _max: { readAt: true } });
    for (const { profileId, _max } of rows) if (_max.readAt) found.push({ profileId, readAt: _max.readAt });
  }
  return found.sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
}

export async function readLatestMaps(accountId: string, readings: readonly LatestReading[]): Promise<Map<string, KeywordMap>> {
  const maps = new Map<string, KeywordMap>();
  for (let from = 0; from < readings.length; from += READINGS_AT_ONCE) {
    const rows = await db.gridReading.findMany({ where: { accountId, source: "real", OR: readings.slice(from, from + READINGS_AT_ONCE).map(({ profileId, readAt }) => ({ profileId, readAt })) }, select: { ...GRID_ROW, profileId: true } });
    for (const { profileId, ...row } of rows) {
      const [map] = keywordMaps([storedGrid(row)]);
      if (map) maps.set(profileId, map);
    }
  }
  return maps;
}

async function readFirstReading(accountId: string, profileId: string): Promise<FirstReading> {
  const [suggested, place] = await Promise.all([keywordSuggestions(accountId, profileId), previewPlace(accountId, profileId)]);
  return { keyword: suggested?.suggestions[0]?.keyword ?? "", center: place.position };
}

async function readScheduled(accountId: string, profileId: string): Promise<ReadonlySet<string>> {
  const schedules = await keywordSchedules(accountId, profileId);
  return new Set(schedules.filter((schedule) => schedule.active).map((schedule) => keywordKey(schedule.keyword)));
}

export async function readPerformance(accountId: string, location: string): Promise<Performance | null> {
  const latest = await db.insightsDay.findFirst({ where: { accountId, location }, orderBy: { day: "desc" }, select: { day: true } });
  return latest ? performanceOf(await readDays(accountId, location, dayPlus(latest.day, -DAYS_READ), latest.day)) : null;
}

const WAITING_REVIEW = { googleReply: null, state: { not: "published" } } as const satisfies Prisma.ProfileReviewWhereInput;

async function readWaitingReviews(accountId: string, location: string): Promise<WaitingReviews | null> {
  const { _count: count, _min: first } = await db.profileReview.aggregate({ where: { accountId, location, ...WAITING_REVIEW }, _count: { _all: true }, _min: { reviewedAt: true } });
  return count._all && first.reviewedAt ? { count: count._all, oldest: first.reviewedAt } : null;
}

export async function waitingReviewsByProfile(accountId: string): Promise<Map<string, WaitingReviews>> {
  const [profiles, rows] = await Promise.all([
    db.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, select: { id: true, googleLocation: true } }),
    db.profileReview.groupBy({ by: ["location"], where: { accountId, ...WAITING_REVIEW }, _count: { _all: true }, _min: { reviewedAt: true } }),
  ]);
  const byLocation = new Map(rows.map((row) => [row.location, row]));
  const waiting = new Map<string, WaitingReviews>();
  for (const { id, googleLocation } of profiles) {
    const row = googleLocation ? byLocation.get(googleLocation) : undefined;
    if (row?._min.reviewedAt) waiting.set(id, { count: row._count._all, oldest: row._min.reviewedAt });
  }
  return waiting;
}

export async function readDashboard(accountId: string, business: DashboardBusiness): Promise<Dashboard> {
  const location = business.googleLocation;
  const [maps, scheduled, performance, readings, reviews] = await Promise.all([
    readMaps(accountId, business.id),
    readScheduled(accountId, business.id),
    location ? readPerformance(accountId, location) : null,
    chartReadings(accountId, business.id),
    location ? readWaitingReviews(accountId, location) : null,
  ]);
  return { maps, firstReading: maps.length ? null : await readFirstReading(accountId, business.id), scheduled, performance, health: healthTrend(readings), reviews };
}
