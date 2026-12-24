import { gridMetrics } from "@/features/grid/metrics";
import type { Center, SpacingMeters } from "@/features/grid/lattice";
import { LEVEL_DEPTH, rankBand, storedLevel, type GridPoint, type RankBand } from "@/features/grid/model";
import type { IdItem } from "@/features/health/health";
import type { ReadingPoint } from "@/features/health/history-model";
import type { DayRow } from "@/features/insights/history";
import { dayPlus } from "@/platform/google-business/performance-api";

import type { ProfileHealth } from "./model";

export const WINDOW_DAYS = 28;
const KEYWORDS_SHOWN = 6;
const READINGS_SHOWN = 4;
const FIXES_SHOWN = 2;
const REPORT_DELAY_DAYS = 7;
const SMOOTH_DAYS = 7;
const SMALL_HOURS_END = 5;
const NOON = 12;
const EVENING = 18;

export type DayPart = "morning" | "afternoon" | "evening";

export function dayPart(hour: number): DayPart {
  if (hour >= SMALL_HOURS_END && hour < NOON) return "morning";
  return hour >= NOON && hour < EVENING ? "afternoon" : "evening";
}

export type Trend = { total: number; change: number | null; line: number[] };
export type Performance = { contacts: Trend; views: Trend };

const contactsOf = (row: DayRow) => row.calls + row.directions + row.website + row.messages + row.bookings;
const viewsOf = (row: DayRow) => row.searchMobile + row.searchDesktop + row.mapsMobile + row.mapsDesktop;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

function lastReported(rows: readonly DayRow[]): string | null {
  const latest = rows.at(-1)?.day;
  if (!latest) return null;
  const oldest = dayPlus(latest, -REPORT_DELAY_DAYS);
  return rows.findLast((row) => row.day >= oldest && contactsOf(row) + viewsOf(row) > 0)?.day ?? latest;
}

function trendOf(rows: readonly DayRow[], to: string, valueOf: (row: DayRow) => number): Trend {
  const byDay = new Map(rows.map((row) => [row.day, valueOf(row)]));
  const first = rows[0]!.day;
  const from = dayPlus(to, 1 - WINDOW_DAYS);
  const days = Array.from({ length: WINDOW_DAYS }, (_, index) => dayPlus(from, index));
  const total = sum(days.map((day) => byDay.get(day) ?? 0));
  const comparable = first <= dayPlus(from, -WINDOW_DAYS);
  const before = sum(days.map((day) => byDay.get(dayPlus(day, -WINDOW_DAYS)) ?? 0));
  const line = days.flatMap((day) => {
    const week = Array.from({ length: SMOOTH_DAYS }, (_, index) => dayPlus(day, -index)).filter((other) => other >= first);
    return week.length ? [sum(week.map((other) => byDay.get(other) ?? 0)) / week.length] : [];
  });
  return { total, change: comparable ? total - before : null, line };
}

export function performanceOf(rows: readonly DayRow[]): Performance | null {
  const to = lastReported(rows);
  return to ? { contacts: trendOf(rows, to, contactsOf), views: trendOf(rows, to, viewsOf) } : null;
}

export type StoredGrid = {
  id: string;
  keyword: string;
  size: number;
  level: string;
  shape: string;
  spacing: SpacingMeters;
  center: Center | null;
  business: Center | null;
  readAt: Date;
  points: GridPoint[];
};
export type MapPin = { row: number; column: number; rank: number | null; band: RankBand };
export type MapReading = { id: string; readAt: Date; pins: MapPin[]; top3Percent: number; bands: Record<RankBand, number> };
export type KeywordMap = { keyword: string; size: number; spacing: SpacingMeters; center: Center | null; business: Center | null; readings: [MapReading, ...MapReading[]] };

export const keywordKey = (keyword: string) => keyword.trim().toLowerCase();
type ComparedGrid = Pick<StoredGrid, "keyword" | "shape" | "level" | "center" | "business">;
const centerKey = ({ center, business }: ComparedGrid) => (center && center !== business ? `${center.latitude},${center.longitude}` : "business");
export const comparableKey = (grid: ComparedGrid) => [keywordKey(grid.keyword), grid.shape, grid.level, centerKey(grid)].join("|");

function mapReading(grid: StoredGrid): MapReading {
  const pins = grid.points.map(({ row, column, rank }) => ({ row, column, rank, band: rankBand(rank) }));
  const bands: Record<RankBand, number> = { topo: 0, meio: 0, fundo: 0, fora: 0 };
  for (const pin of pins) bands[pin.band] += 1;
  return { id: grid.id, readAt: grid.readAt, pins, bands, top3Percent: gridMetrics(grid.points, LEVEL_DEPTH[storedLevel(grid.level)]).solv };
}

export function keywordMaps(newestFirst: readonly StoredGrid[]): KeywordMap[] {
  const readable = newestFirst.filter((grid) => grid.points.length > 0);
  const latest = new Map<string, StoredGrid>();
  for (const grid of readable) if (!latest.has(keywordKey(grid.keyword))) latest.set(keywordKey(grid.keyword), grid);
  return [...latest.values()].slice(0, KEYWORDS_SHOWN).map((grid) => {
    const older = readable.filter((other) => other.readAt < grid.readAt && comparableKey(other) === comparableKey(grid)).slice(0, READINGS_SHOWN - 1);
    return { keyword: grid.keyword, size: grid.size, spacing: grid.spacing, center: grid.center, business: grid.business, readings: [mapReading(grid), ...older.map(mapReading)] };
  });
}

export function mapChange(map: KeywordMap): { points: number; since: Date } | null {
  const [latest, before] = map.readings;
  return before ? { points: latest.top3Percent - before.top3Percent, since: before.readAt } : null;
}

export type HealthTrend = { score: number; change: { points: number; since: Date } | null; line: number[] };

export function healthTrend(oldestFirst: readonly ReadingPoint[]): HealthTrend | null {
  const latest = oldestFirst.at(-1);
  if (!latest) return null;
  const before = oldestFirst.at(-2);
  return { score: latest.score, change: before ? { points: latest.score - before.score, since: before.readAt } : null, line: oldestFirst.map((point) => point.score) };
}

export type WaitingReviews = { count: number; oldest: Date };
export type Step = { kind: "reviews"; waiting: WaitingReviews } | { kind: "credits" } | { kind: "fix"; item: IdItem; points: number; score: number };

export function buildSteps(input: { reviews: WaitingReviews | null; health: ProfileHealth | null; needsCredits: boolean }): Step[] {
  const { reviews, health, needsCredits } = input;
  const fixes = (health?.items ?? [])
    .filter((item) => item.pointsLost > 0)
    .sort((a, b) => b.pointsLost - a.pointsLost)
    .slice(0, FIXES_SHOWN);
  return [
    ...(reviews ? [{ kind: "reviews" as const, waiting: reviews }] : []),
    ...(needsCredits ? [{ kind: "credits" as const }] : []),
    ...fixes.map((item) => ({ kind: "fix" as const, item: item.id, points: item.pointsLost, score: health!.nota })),
  ];
}
