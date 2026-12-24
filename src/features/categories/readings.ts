import "server-only";

import { rowView, type GridReadingView } from "@/features/grid/store";
import { db } from "@/platform/db/db";

const KEYWORDS_SHOWN = 6;
const READINGS_SEARCHED = 100;

export async function latestGridByKeyword(accountId: string, profileId: string): Promise<GridReadingView[]> {
  const recent = await db.gridReading.findMany({
    where: { accountId, profileId, source: "real" },
    orderBy: { readAt: "desc" },
    take: READINGS_SEARCHED,
    select: { id: true, keyword: true },
  });
  const latest = new Map<string, string>();
  for (const { id, keyword } of recent) {
    const key = keyword.trim().toLowerCase();
    if (!latest.has(key)) latest.set(key, id);
  }
  const ids = [...latest.values()].slice(0, KEYWORDS_SHOWN);
  if (!ids.length) return [];
  const rows = await db.gridReading.findMany({ where: { id: { in: ids }, accountId, profileId } });
  return ids.flatMap((id) => {
    const row = rows.find((r) => r.id === id);
    return (row && rowView(row)) || [];
  });
}
