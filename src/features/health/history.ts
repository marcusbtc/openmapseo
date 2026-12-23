import "server-only";

import { db } from "@/platform/db/db";

import { CHART_LIMIT, COMPARE_LIMIT, HISTORY_PAGE_SIZE, compareReadings, historyChange, readingParam, storedReading, type Comparison, type HistoryPage, type HistoryRow, type ReadingPoint, type StoredReading } from "./history-model";

export { HISTORY_PAGE_SIZE };

const ROW = { id: true, readAt: true, score: true, profileJson: true } as const;
const NEWEST_FIRST = [{ readAt: "desc" as const }, { id: "desc" as const }];
const SCAN = 50;

export async function readingHistory(accountId: string, profileId: string, requestedPage: number): Promise<HistoryPage> {
  const where = { accountId, profileId };
  const total = await db.healthReading.count({ where });
  const pages = Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pages);
  const found = await db.healthReading.findMany({ where, orderBy: [{ readAt: "desc" }, { id: "desc" }], skip: (page - 1) * HISTORY_PAGE_SIZE, take: HISTORY_PAGE_SIZE + 1, select: ROW });
  const readings = found.map(storedReading);
  const rows = readings.slice(0, HISTORY_PAGE_SIZE).map((reading, index): HistoryRow => {
    const change = historyChange(reading, readings[index + 1] ?? null);
    return { id: reading.id, readAt: reading.readAt, score: reading.score, ...change, older: reading.profile === null };
  });
  return { total, page, pages, rows };
}

export async function storedReadingById(accountId: string, profileId: string, readingId: string): Promise<StoredReading | null> {
  const row = await db.healthReading.findFirst({ where: { id: readingId, accountId, profileId }, select: ROW });
  return row ? storedReading(row) : null;
}

export async function shownReading(accountId: string, profileId: string): Promise<StoredReading | null> {
  for (let skip = 0; ; skip += SCAN) {
    const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: NEWEST_FIRST, skip, take: SCAN, select: ROW });
    const found = rows.map(storedReading).find((reading) => reading.profile !== null);
    if (found || rows.length < SCAN) return found ?? null;
  }
}

export async function chartReadings(accountId: string, profileId: string): Promise<ReadingPoint[]> {
  const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: [{ readAt: "desc" }, { id: "desc" }], take: CHART_LIMIT, select: ROW });
  return rows.map(storedReading).reverse().map(({ id, readAt, score }) => ({ id, readAt, score }));
}

export async function compareOptions(accountId: string, profileId: string): Promise<ReadingPoint[]> {
  const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: [{ readAt: "desc" }, { id: "desc" }], take: COMPARE_LIMIT, select: ROW });
  return rows.map(storedReading).map(({ id, readAt, score }) => ({ id, readAt, score }));
}

export type HealthQuery = { reading?: string | string[]; from?: string | string[]; to?: string | string[] };

export type OpenView = { kind: "latest" } | { kind: "reading"; reading: StoredReading } | { kind: "compare"; comparison: Comparison } | { kind: "same" } | { kind: "refused" };

async function comparison(accountId: string, profileId: string, from: string, to: string): Promise<OpenView> {
  if (from === to) return { kind: "same" };
  const [a, b] = await Promise.all([storedReadingById(accountId, profileId, from), storedReadingById(accountId, profileId, to)]);
  if (!a || !b) return { kind: "refused" };
  return { kind: "compare", comparison: a.readAt <= b.readAt ? compareReadings(a, b) : compareReadings(b, a) };
}

export async function openView(accountId: string, profileId: string, query: HealthQuery, shownId: string | null): Promise<OpenView> {
  const reading = readingParam(query.reading);
  const from = readingParam(query.from);
  const to = readingParam(query.to);
  if (reading === null || from === null || to === null) return { kind: "refused" };
  if (from !== undefined || to !== undefined) return from && to ? comparison(accountId, profileId, from, to) : { kind: "refused" };
  if (reading === undefined || reading === shownId) return { kind: "latest" };
  const found = await storedReadingById(accountId, profileId, reading);
  return found ? { kind: "reading", reading: found } : { kind: "refused" };
}
