import { gridMetrics } from "@/features/grid/metrics";
import { LEVEL_DEPTH, rankBand, storedLevel, type GridPoint, type RankBand } from "@/features/grid/model";
import type { DayRow } from "@/features/insights/history";
import { dayPlus } from "@/platform/google-business/performance-api";

import type { Wait } from "./model";

export const WINDOW_DAYS = 28;
export const KEYWORDS_SHOWN = 4;
export const STEPS_SHOWN = 4;
export const STALE_SCAN_DAYS = 30;
const LOW_STARS = 3;
const REPORT_DELAY_DAYS = 7;
const DAY = 86_400_000;

export const METRICS = ["views", "calls", "directions", "website", "messages", "bookings"] as const;
export type Metric = (typeof METRICS)[number];
const ALWAYS_SHOWN: readonly Metric[] = ["views", "calls", "directions", "website"];

export type MetricSeries = { metric: Metric; now: number; before: number | null; change: number | null; days: number[]; previousDays: number[] | null };
export type Performance = { from: string; to: string; previousFrom: string; previousTo: string; days: string[]; metrics: MetricSeries[] };

const valueOf = (row: DayRow | undefined, metric: Metric): number => {
  if (!row) return 0;
  return metric === "views" ? row.searchMobile + row.searchDesktop + row.mapsMobile + row.mapsDesktop : row[metric];
};

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export function percentChange(now: number, before: number): number | null {
  return before > 0 ? Math.round(((now - before) / before) * 100) : null;
}

function lastReported(rows: readonly DayRow[]): string | null {
  const latest = rows.at(-1)?.day;
  if (!latest) return null;
  const oldest = dayPlus(latest, -REPORT_DELAY_DAYS);
  return rows.findLast((row) => row.day >= oldest && METRICS.some((metric) => valueOf(row, metric) > 0))?.day ?? latest;
}

export function performanceOf(rows: readonly DayRow[]): Performance | null {
  const to = lastReported(rows);
  if (!to) return null;
  const from = dayPlus(to, 1 - WINDOW_DAYS);
  const previousTo = dayPlus(from, -1);
  const previousFrom = dayPlus(previousTo, 1 - WINDOW_DAYS);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const comparable = rows[0]!.day <= previousFrom;
  const days = Array.from({ length: WINDOW_DAYS }, (_, index) => dayPlus(from, index));
  const metrics = METRICS.flatMap((metric): MetricSeries[] => {
    const current = days.map((day) => valueOf(byDay.get(day), metric));
    const previous = comparable ? days.map((day) => valueOf(byDay.get(dayPlus(day, -WINDOW_DAYS)), metric)) : null;
    const now = sum(current);
    const before = previous ? sum(previous) : null;
    if (!ALWAYS_SHOWN.includes(metric) && !now && !before) return [];
    return [{ metric, now, before, change: before === null ? null : percentChange(now, before), days: current, previousDays: previous }];
  });
  return { from, to, previousFrom, previousTo, days, metrics };
}

export type StoredGrid = { id: string; keyword: string; size: number; level: string; shape: string; nearAverage: number; readAt: Date; points: GridPoint[] };
export type MapPin = { row: number; column: number; rank: number | null; band: RankBand };
export type KeywordMap = {
  id: string;
  keyword: string;
  size: number;
  readAt: Date;
  pins: MapPin[];
  total: number;
  inTop3: number;
  top3Percent: number;
  nearAverage: number;
  bands: Record<RankBand, number>;
  previous: { readAt: Date; top3Percent: number } | null;
};

const keywordKey = (keyword: string) => keyword.trim().toLowerCase();
const comparableKey = (grid: StoredGrid) => [keywordKey(grid.keyword), grid.shape, grid.level].join("|");
const metricsOf = (grid: StoredGrid) => gridMetrics(grid.points, LEVEL_DEPTH[storedLevel(grid.level)]);

export function keywordMaps(newestFirst: readonly StoredGrid[], shown = KEYWORDS_SHOWN): KeywordMap[] {
  const readable = newestFirst.filter((grid) => grid.points.length > 0);
  const latest = new Map<string, StoredGrid>();
  for (const grid of readable) if (!latest.has(keywordKey(grid.keyword))) latest.set(keywordKey(grid.keyword), grid);
  return [...latest.values()].slice(0, shown).map((grid) => {
    const metrics = metricsOf(grid);
    const older = readable.find((other) => other.readAt < grid.readAt && comparableKey(other) === comparableKey(grid));
    const pins = grid.points.map(({ row, column, rank }) => ({ row, column, rank, band: rankBand(rank) }));
    const bands: Record<RankBand, number> = { topo: 0, meio: 0, fundo: 0, fora: 0 };
    for (const pin of pins) bands[pin.band] += 1;
    return {
      id: grid.id,
      keyword: grid.keyword,
      size: grid.size,
      readAt: grid.readAt,
      pins,
      total: pins.length,
      inTop3: metrics.inTop3,
      top3Percent: metrics.solv,
      nearAverage: grid.nearAverage,
      bands,
      previous: older ? { readAt: older.readAt, top3Percent: metricsOf(older).solv } : null,
    };
  });
}

export type ReviewLine = { id: string; author: string; stars: number; text: string; reviewedAt: Date; answered: boolean };
export type ReviewSummary = { waiting: number; low: number; last30Days: number; lines: ReviewLine[] };

export type RivalLine = { name: string; rank: number | null; rating: number | null; reviewCount: number | null; you: boolean };
export type Rivals = { term: string; lines: RivalLine[] };

export function rivalLines(
  reading: { term: string; you: Omit<RivalLine, "you">; competitors: ReadonlyArray<Omit<RivalLine, "you">> },
  shown = 4,
): Rivals {
  const { name, rank, rating, reviewCount } = reading.you;
  const others = reading.competitors.slice(0, shown).map((rival) => ({ name: rival.name, rank: rival.rank, rating: rival.rating, reviewCount: rival.reviewCount, you: false }));
  const lines = [...others, { name, rank, rating, reviewCount, you: true }];
  return { term: reading.term, lines: lines.sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity)) };
}

export type Step =
  | { kind: "wait"; urgency: number; wait: Wait }
  | { kind: "reviews"; urgency: number; waiting: number; low: number }
  | { kind: "scan"; urgency: number; days: number }
  | { kind: "rivals"; urgency: number };

const WAIT_URGENCY: Record<Wait["priority"], number> = { alta: 1, hoje: 2, semana: 5 };

export function buildSteps(input: { waits: readonly Wait[]; reviews: ReviewSummary | null; latestScan: Date | null; hasRivals: boolean; now: Date }): Step[] {
  const steps: Step[] = input.waits.map((wait) => ({ kind: "wait", urgency: WAIT_URGENCY[wait.priority], wait }));
  if (input.reviews?.waiting) steps.push({ kind: "reviews", urgency: input.reviews.low ? 0 : 3, waiting: input.reviews.waiting, low: input.reviews.low });
  const age = input.latestScan ? Math.floor((input.now.getTime() - input.latestScan.getTime()) / DAY) : 0;
  if (age >= STALE_SCAN_DAYS) steps.push({ kind: "scan", urgency: 4, days: age });
  if (!input.hasRivals) steps.push({ kind: "rivals", urgency: 6 });
  return steps.sort((a, b) => a.urgency - b.urgency);
}

export const isLow = (stars: number) => stars <= LOW_STARS;
