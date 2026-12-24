import "server-only";

import { db } from "@/platform/db/db";
import { buildInsights, dayPlus, isoDay, REPORT_DELAY_DAYS, reportedWindows, totals, windows, type Insights, type InsightsPeriod, type PerformanceClient, type Term, type Totals } from "@/platform/google-business/performance-api";

import { completeMonths, coverage, daysFromSerie, DAY_FIELDS, googleFloor, mergeSerie, monthsBetween, serieFromDays, settledMonths, termsSettledOn, termTotals, trendingTerms, TREND_MONTHS, type Coverage, type DayRow, type TermMonthRow, type Trends } from "./history";

export type HistoryClient = Pick<PerformanceClient, "daily" | "termos">;

export type InsightsWithHistory = Insights & { history: Coverage; trends: Trends };

export const HISTORY_MONTHS = 18;
const READ_MONTHS = TREND_MONTHS * 2;
const WRITE_BATCH = 100;
const MONTHS_AT_ONCE = 4;

const yesterday = (today: Date) => dayPlus(isoDay(today), -1);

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
  const rows = await db.insightsMonth.findMany({ where: { accountId, location, month: { in: [...months] } }, select: { month: true, fetchedAt: true } });
  return rows.filter((r) => isoDay(r.fetchedAt) >= termsSettledOn(r.month)).map((r) => r.month);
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
  const recent = last ? dayPlus(last, -REPORT_DELAY_DAYS) : floor;
  const start = !since || since > floor || recent < floor ? floor : recent;
  if (start > end) return 0;
  return storeDays(accountId, location, daysFromSerie(await client.daily(start, end), end));
}

export async function syncLocation(accountId: string, location: string, client: HistoryClient, today: Date, options: { maxMonths: number }): Promise<{ days: number; months: number }> {
  const days = await syncDays(accountId, location, client, today);
  const months = await syncMonths(accountId, location, client, today, settledMonths(today, HISTORY_MONTHS), options.maxMonths);
  return { days, months };
}

async function readTrends(accountId: string, location: string, client: HistoryClient, today: Date): Promise<Trends> {
  const months = settledMonths(today, READ_MONTHS);
  await syncMonths(accountId, location, client, today, months, READ_MONTHS).catch((error: unknown) => console.warn("[insights-history] terms", error instanceof Error ? error.message : error));
  const [rows, fetched] = await Promise.all([readTermMonths(accountId, location, months), fetchedMonths(accountId, location, months)]);
  return trendingTerms(rows, fetched, today);
}

export async function readInsightsWithHistory(accountId: string, location: string, client: HistoryClient, days: InsightsPeriod, today = new Date()): Promise<InsightsWithHistory> {
  const j = windows(today, days);
  const floor = googleFloor(today);
  const since = await historySince(accountId, location);
  const readFrom = dayPlus(j.previousStart, -REPORT_DELAY_DAYS);
  const liveFrom = !since || since > floor || readFrom < floor ? floor : readFrom;
  const termsFrom = j.inicio < floor ? `${floor.slice(0, 7)}-01` : j.inicio;
  const [live, terms] = await Promise.all([client.daily(liveFrom, j.fim), client.termos(termsFrom, j.fim)]);
  await storeDays(accountId, location, daysFromSerie(live, j.fim)).catch((error: unknown) => console.warn("[insights-history] days", error instanceof Error ? error.message : error));
  const [stored, firstDay, trends] = await Promise.all([readDays(accountId, location, readFrom, j.fim), historySince(accountId, location), readTrends(accountId, location, client, today)]);
  const serie = mergeSerie(serieFromDays(stored), live);
  return { ...buildInsights(serie, terms, days, today), history: coverage(firstDay, floor, reportedWindows(serie, today, days)), trends };
}

export async function refreshLocation(accountId: string, location: string, client: HistoryClient, today = new Date()): Promise<void> {
  const settled = settledMonths(today, HISTORY_MONTHS);
  const have = new Set(await fetchedMonths(accountId, location, settled));
  const open = monthsBetween(settled.at(-1)!, yesterday(today).slice(0, 7)).slice(1);
  const wanted = [...settled.filter((month) => !have.has(month)), ...open].reverse();
  for (let i = 0; i < wanted.length; i += MONTHS_AT_ONCE) {
    const months = wanted.slice(i, i + MONTHS_AT_ONCE);
    const lists = await Promise.all(months.map((month) => client.termos(`${month}-01`, lastDayOf(month))));
    for (const [index, month] of months.entries()) await storeTermMonth(accountId, location, month, lists[index]!, today);
  }
  await syncDays(accountId, location, client, today);
}

async function updatedAt(accountId: string, location: string): Promise<Date | null> {
  const [day, month] = await Promise.all([
    db.insightsDay.aggregate({ where: { accountId, location }, _max: { updatedAt: true } }),
    db.insightsMonth.aggregate({ where: { accountId, location }, _max: { fetchedAt: true } }),
  ]);
  return day._max.updatedAt ?? month._max.fetchedAt;
}

export type StoredInsights = InsightsWithHistory & { updatedAt: string; otherBusinessTerms: Term[] };

export async function readStoredInsights(accountId: string, location: string, days: InsightsPeriod, namesOther: (term: string) => boolean): Promise<StoredInsights | null> {
  const updated = await updatedAt(accountId, location);
  if (!updated) return null;
  const asked = windows(updated, days);
  const months = monthsBetween(asked.inicio.slice(0, 7), asked.fim.slice(0, 7));
  const trendMonths = settledMonths(updated, READ_MONTHS);
  const [stored, since, rows, fetched] = await Promise.all([
    readDays(accountId, location, dayPlus(asked.previousStart, -REPORT_DELAY_DAYS), asked.fim),
    historySince(accountId, location),
    readTermMonths(accountId, location, [...new Set([...months, ...trendMonths])]),
    fetchedMonths(accountId, location, trendMonths),
  ]);
  const serie = serieFromDays(stored);
  const own = rows.filter((row) => !namesOther(row.term));
  const inPeriod = (row: TermMonthRow) => months.includes(row.month);
  const insights = buildInsights(serie, termTotals(own.filter(inPeriod)), days, updated);
  const read = [...new Set(rows.filter(inPeriod).map((row) => row.month))].sort();
  return {
    ...insights,
    termMonths: read.length ? { de: read[0]!, ate: read.at(-1)! } : insights.termMonths,
    history: coverage(since, googleFloor(updated), reportedWindows(serie, updated, days)),
    trends: trendingTerms(own, fetched, updated),
    updatedAt: updated.toISOString(),
    otherBusinessTerms: termTotals(rows.filter((row) => inPeriod(row) && namesOther(row.term))),
  };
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
  const months = settledMonths(today, READ_MONTHS);
  const [rows, fetched] = await Promise.all([readTermMonths(accountId, location, months), fetchedMonths(accountId, location, months)]);
  return trendingTerms(rows, fetched, today);
}
