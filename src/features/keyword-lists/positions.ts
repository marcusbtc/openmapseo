import "server-only";

import { keywordSchedules } from "@/features/campaigns/store";
import { top3Percent } from "@/features/grid/model";
import { foldKey } from "@/features/keywords/types";
import { db } from "@/platform/db/db";
import { dateFormatter } from "@/platform/i18n/dates";

import type { KeywordItem } from "./model";
import { shownRank, type WordPosition, type WordPositions } from "./overview";

export async function readPositions(accountId: string, businessId: string, items: readonly KeywordItem[], locale: string): Promise<WordPositions> {
  const wanted = new Set(items.map((item) => foldKey(item.keyword)));
  if (!wanted.size) return {};
  const readings = await db.gridReading.findMany({
    where: { accountId, profileId: businessId, source: "real" },
    orderBy: { readAt: "desc" },
    distinct: ["keyword"],
    select: { id: true, keyword: true, average: true, inTop3: true, total: true, readAt: true },
  });
  const day = dateFormatter(locale, { day: "numeric", month: "short" });
  const positions: Record<string, WordPosition> = {};
  for (const reading of readings) {
    const key = foldKey(reading.keyword);
    if (!wanted.has(key) || positions[key]) continue;
    positions[key] = { readingId: reading.id, rank: shownRank(reading.average), top3Percent: top3Percent(reading.inTop3, reading.total), readOn: day.format(reading.readAt) };
  }
  return positions;
}

export async function hasScheduledWord(accountId: string, businessId: string, items: readonly KeywordItem[]): Promise<boolean> {
  const wanted = new Set(items.map((item) => foldKey(item.keyword)));
  const schedules = await keywordSchedules(accountId, businessId);
  return schedules.some((schedule) => schedule.active && wanted.has(foldKey(schedule.keyword)));
}
