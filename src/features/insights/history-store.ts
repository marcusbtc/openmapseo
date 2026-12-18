import "server-only";

import { db } from "@/platform/db/db";
import { buildInsights, isoDay, totals, windows, type Insights, type InsightsPeriod, type PerformanceClient, type Term, type Totals } from "@/platform/google-business/performance-api";

import { completeMonths, coverage, daysFromSerie, DAY_FIELDS, googleFloor, mergeSerie, serieFromDays, trendingTerms, TREND_MONTHS, type Coverage, type DayRow, type TermMonthRow, type Trends } from "./history";

export type HistoryClient = Pick<PerformanceClient, "daily" | "termos">;

export type InsightsWithHistory = Insights & { history: Coverage; trends: Trends };

export const HISTORY_MONTHS = 18;
const RECENT_DAYS = 7;
const READ_MONTHS = TREND_MONTHS * 2;
const DAY = 86_400_000;
const WRITE_BATCH = 100;

const startOfDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const yesterday = (today: Date) => isoDay(new Date(startOfDay(today) - DAY));
const daysBefore = (day: string, n: number) => isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() - n * DAY));

function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return isoDay(new Date(Date.UTC(y, m, 0)));
}

export async function storeDays(accountId: string, location: string, rows: readonly DayRow[]): Promise<number> {
  for (let i = 0; i < rows.length; i += WRITE_BATCH) {
    await db.$transaction(
      rows.slice(i, i + WRITE_BATCH).map(({ day, ...values }) =>
        db.insightsDay.upsert({ where: { accountId_location_day: { accountId, location, day } }, create: { accountId, location, day, ...values }, update: values }),
      ),
    );
  }
  return rows.length;
}

export async function readDays(accountId: string, location: string, from: string, to: string): Promise<DayRow[]> {
  const rows = await db.insightsDay.findMany({ where: { accountId, location, day: { gte: from, lte: to } }, orderBy: { day: "asc" } });
  return rows.map((r) => {
    const row = { day: r.day } as DayRow;
    for (const field of DAY_FIELDS) row[field] = r[field];
    return row;
  });
}

export async function historySince(accountId: string, location: string): Promise<string | null> {
  const first = await db.insightsDay.findFirst({ where: { accountId, location }, orderBy: { day: "asc" }, select: { day: true } });
  return first?.day ?? null;
}

async function latestDay(accountId: string, location: string): Promise<string | null> {
  const last = await db.insightsDay.findFirst({ where: { accountId, location }, orderBy: { day: "desc" }, select: { day: true } });
  return last?.day ?? null;
}

export async function storeTermMonth(accountId: string, location: string, month: string, terms: readonly Term[], now: Date): Promise<void> {
  const unique = new Map<string, Term>();
  for (const t of terms) if (!unique.has(t.termo.toLowerCase())) unique.set(t.termo.toLowerCase(), t);
  await db.$transaction([
    db.searchTermMonth.deleteMany({ where: { accountId, location, month } }),
    db.searchTermMonth.createMany({ data: [...unique.values()].map((t) => ({ accountId, location, month, term: t.termo, impressions: t.valor, below: t.below })) }),
    db.insightsMonth.upsert({ where: { accountId_location_month: { accountId, location, month } }, create: { accountId, location, month, terms: unique.size, fetchedAt: now }, update: { terms: unique.size, fetchedAt: now } }),
  ]);
}

async function fetchedMonths(accountId: string, location: string, months: readonly string[]): Promise<string[]> {
  const rows = await db.insightsMonth.findMany({ where: { accountId, location, month: { in: [...months] } }, select: { month: true } });
  return rows.map((r) => r.month);
}

async function readTermMonths(accountId: string, location: string, months: readonly string[]): Promise<TermMonthRow[]> {
  return db.searchTermMonth.findMany({ where: { accountId, location, month: { in: [...months] } }, select: { month: true, term: true, impressions: true, below: true } });
}

async function syncMonths(accountId: string, location: string, client: HistoryClient, today: Date, wanted: readonly string[], max: number): Promise<number> {
  if (max <= 0) return 0;
  const have = new Set(await fetchedMonths(accountId, location, wanted));
  const missing = wanted.filter((m) => !have.has(m)).reverse().slice(0, max);
  let stored = 0;
  for (const month of missing) {
    const terms = await client.termos(`${month}-01`, lastDayOf(month));
    await storeTermMonth(accountId, location, month, terms, today);
    stored += 1;
  }
  return stored;
}

async function syncDays(accountId: string, location: string, client: HistoryClient, today: Date): Promise<number> {
  const floor = googleFloor(today);
  const end = yesterday(today);
  const [since, last] = await Promise.all([historySince(accountId, location), latestDay(accountId, location)]);
  const start = !since || !last || since > floor ? floor : daysBefore(last, RECENT_DAYS) < floor ? floor : daysBefore(last, RECENT_DAYS);
  if (start > end) return 0;
  return storeDays(accountId, location, daysFromSerie(await client.daily(start, end), end));
}

export async function syncLocation(accountId: string, location: string, client: HistoryClient, today: Date, options: { maxMonths: number }): Promise<{ days: number; months: number }> {
  const days = await syncDays(accountId, location, client, today);
  const months = await syncMonths(accountId, location, client, today, completeMonths(today, HISTORY_MONTHS), options.maxMonths);
  return { days, months };
}

async function readTrends(accountId: string, location: string, client: HistoryClient, today: Date): Promise<Trends> {
  const months = completeMonths(today, READ_MONTHS);
  await syncMonths(accountId, location, client, today, months, READ_MONTHS).catch((error: unknown) => console.warn("[insights-history] terms", error instanceof Error ? error.message : error));
  const [rows, fetched] = await Promise.all([readTermMonths(accountId, location, months), fetchedMonths(accountId, location, months)]);
  return trendingTerms(rows, fetched, today);
}

export async function readInsightsWithHistory(accountId: string, location: string, client: HistoryClient, days: InsightsPeriod, today = new Date()): Promise<InsightsWithHistory> {
  const j = windows(today, days);
  const floor = googleFloor(today);
  const since = await historySince(accountId, location);
  const liveFrom = !since || since > floor || j.previousStart < floor ? floor : j.previousStart;
  const termsFrom = j.inicio < floor ? `${floor.slice(0, 7)}-01` : j.inicio;
  const [live, terms] = await Promise.all([client.daily(liveFrom, j.fim), client.termos(termsFrom, j.fim)]);
  await storeDays(accountId, location, daysFromSerie(live, j.fim)).catch((error: unknown) => console.warn("[insights-history] days", error instanceof Error ? error.message : error));
  const [stored, firstDay, trends] = await Promise.all([readDays(accountId, location, j.previousStart, j.fim), historySince(accountId, location), readTrends(accountId, location, client, today)]);
  const insights = buildInsights(mergeSerie(serieFromDays(stored), live), terms, days, today);
  return { ...insights, history: coverage(firstDay, floor, j), trends };
}

export type MonthTotals = { month: string; days: number; totals: Totals };

export async function readLocationHistory(accountId: string, location: string, months: number, today = new Date()): Promise<{ since: string | null; months: MonthTotals[] }> {
  const list = completeMonths(today, months);
  const rows = await readDays(accountId, location, `${list[0]}-01`, lastDayOf(list.at(-1)!));
  const serie = serieFromDays(rows);
  const result: MonthTotals[] = [];
  for (const month of list) {
    const count = rows.filter((r) => r.day.startsWith(month)).length;
    if (count) result.push({ month, days: count, totals: totals(serie, `${month}-01`, lastDayOf(month)) });
  }
  return { since: await historySince(accountId, location), months: result };
}

export async function readStoredTrends(accountId: string, location: string, today = new Date()): Promise<Trends> {
  const months = completeMonths(today, READ_MONTHS);
  const [rows, fetched] = await Promise.all([readTermMonths(accountId, location, months), fetchedMonths(accountId, location, months)]);
  return trendingTerms(rows, fetched, today);
}
