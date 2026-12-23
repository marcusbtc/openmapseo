import "server-only";

import { db } from "@/platform/db/db";

import { historyChange, storedReading, type StoredReading } from "./history-model";

export const HISTORY_PAGE_SIZE = 20;
export const CHART_LIMIT = 24;
export const COMPARE_LIMIT = 60;

const ROW = { id: true, readAt: true, score: true, profileJson: true } as const;

export type HistoryRow = { id: string; readAt: Date; score: number; delta: number | null; changed: number | null; older: boolean };

export type HistoryPage = { total: number; page: number; pages: number; rows: HistoryRow[] };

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

export type ReadingPoint = { id: string; readAt: Date; score: number };

export async function chartReadings(accountId: string, profileId: string): Promise<ReadingPoint[]> {
  const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: [{ readAt: "desc" }, { id: "desc" }], take: CHART_LIMIT, select: ROW });
  return rows.map(storedReading).reverse().map(({ id, readAt, score }) => ({ id, readAt, score }));
}

export async function compareOptions(accountId: string, profileId: string): Promise<ReadingPoint[]> {
  const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: [{ readAt: "desc" }, { id: "desc" }], take: COMPARE_LIMIT, select: ROW });
  return rows.map(storedReading).map(({ id, readAt, score }) => ({ id, readAt, score }));
}
