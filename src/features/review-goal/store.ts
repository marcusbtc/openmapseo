import "server-only";

import { readReadingJson } from "@/features/competitors/model";
import { db } from "@/platform/db/db";

import type { Rival } from "./goal";

export async function competitorRivals(accountId: string, profileId: string, limit = 3): Promise<Rival[]> {
  const rows = await db.competitorReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: 3, select: { dataJson: true } });
  for (const row of rows) {
    const reading = readReadingJson(row.dataJson);
    if (reading) return reading.competitors.slice(0, limit).map((c) => ({ name: c.name, rating: c.rating, reviewCount: c.reviewCount }));
  }
  return [];
}
