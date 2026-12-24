import "server-only";

import { KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { keywordSchedules } from "@/features/campaigns/store";
import { storedGridCenter } from "@/features/grid/grid-center";
import { rankBand, storedSpacing, top3Percent } from "@/features/grid/model";
import { readingShapeKey, storedPoints } from "@/features/grid/store";
import { comparableKey } from "@/features/home/dashboard-model";
import { foldKey } from "@/features/keywords/types";
import { db } from "@/platform/db/db";
import { dateFormatter } from "@/platform/i18n/dates";

import type { KeywordItem } from "./model";
import { shownRank, type WordPosition, type WordPositions } from "./overview";

const OLDER_READ = 1_000;

const READING = {
  id: true,
  keyword: true,
  size: true,
  level: true,
  pinsJson: true,
  spacingMeters: true,
  latitude: true,
  longitude: true,
  centerLatitude: true,
  centerLongitude: true,
  average: true,
  inTop3: true,
  total: true,
  readAt: true,
} as const;

type ReadingRow = {
  id: string;
  keyword: string;
  size: number;
  level: string;
  pinsJson: string | null;
  spacingMeters: number | null;
  latitude: number | null;
  longitude: number | null;
  centerLatitude: number | null;
  centerLongitude: number | null;
  average: number;
  inTop3: number;
  total: number;
  readAt: Date;
};

function placeOf(row: ReadingRow) {
  const business = row.latitude === null || row.longitude === null ? null : { latitude: row.latitude, longitude: row.longitude };
  return { business, center: storedGridCenter(row) ?? business };
}

const shapeOf = (row: ReadingRow) => comparableKey({ keyword: foldKey(row.keyword), shape: readingShapeKey(row), level: row.level, ...placeOf(row) });
const percentOf = (row: ReadingRow) => top3Percent(row.inTop3, row.total);

export async function readPositions(accountId: string, businessId: string, items: readonly KeywordItem[], locale: string): Promise<WordPositions> {
  const wanted = new Set(items.map((item) => foldKey(item.keyword)));
  if (!wanted.size) return {};
  const where = { accountId, profileId: businessId, source: "real" };
  const newest = await db.gridReading.findMany({ where, orderBy: { readAt: "desc" }, distinct: ["keyword"], select: { id: true, keyword: true } });
  const spellings = newest.filter((reading) => wanted.has(foldKey(reading.keyword)));
  const latest = new Map<string, string>();
  for (const { id, keyword } of spellings) if (!latest.has(foldKey(keyword))) latest.set(foldKey(keyword), id);
  if (!latest.size) return {};
  const [rows, history] = await Promise.all([
    db.gridReading.findMany({ where: { ...where, id: { in: [...latest.values()] } }, select: { ...READING, pointsJson: true } }),
    db.gridReading.findMany({ where: { ...where, keyword: { in: spellings.map(({ keyword }) => keyword) } }, orderBy: { readAt: "desc" }, take: OLDER_READ, select: READING }),
  ]);
  const day = dateFormatter(locale, { day: "numeric", month: "short" });
  const positions: Record<string, WordPosition> = {};
  for (const row of rows) {
    const before = history.find((other) => other.readAt < row.readAt && shapeOf(other) === shapeOf(row));
    positions[foldKey(row.keyword)] = {
      readingId: row.id,
      rank: shownRank(row.average),
      top3Percent: percentOf(row),
      readOn: day.format(row.readAt),
      change: before ? { points: percentOf(row) - percentOf(before), since: day.format(before.readAt) } : null,
      map: {
        size: row.size,
        spacing: storedSpacing(row.spacingMeters),
        ...placeOf(row),
        pins: storedPoints(row.pointsJson).map(({ row: line, column, rank }) => ({ row: line, column, rank, band: rankBand(rank) })),
      },
    };
  }
  return positions;
}

export async function scheduledWords(accountId: string, businessId: string, items: readonly KeywordItem[]): Promise<string[]> {
  const wanted = new Set(items.map((item) => foldKey(item.keyword)));
  const schedules = await keywordSchedules(accountId, businessId);
  return schedules.filter((schedule) => schedule.active).map((schedule) => foldKey(schedule.keyword)).filter((key) => wanted.has(key));
}

export async function wordsToSchedule(accountId: string, businessId: string | null, items: readonly KeywordItem[], first: string): Promise<string[]> {
  const scheduled = new Set(businessId ? await scheduledWords(accountId, businessId, items) : []);
  const waiting = items.map((item) => item.keyword).filter((keyword) => !scheduled.has(foldKey(keyword)));
  const opened = waiting.filter((keyword) => foldKey(keyword) === foldKey(first));
  return [...new Set([...opened, ...waiting])].slice(0, KEYWORDS_MAX);
}
