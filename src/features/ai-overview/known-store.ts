import "server-only";

import { readReadingJson } from "@/features/competitors/model";
import { db } from "@/platform/db/db";

import { sameBusiness } from "./mentions";

const MAX_KNOWN = 40;

function gridNames(json: string): string[] {
  try {
    const raw: unknown = JSON.parse(json);
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => (entry && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string" ? [(entry as { name: string }).name] : []));
  } catch {
    return [];
  }
}

export async function knownBusinesses(accountId: string, profileId: string): Promise<string[]> {
  const [competitors, grids] = await Promise.all([
    db.competitorReading.findFirst({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, select: { dataJson: true } }),
    db.gridReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: 3, select: { competitorsJson: true } }),
  ]);
  const names = [...(competitors ? (readReadingJson(competitors.dataJson)?.competitors.map((c) => c.name) ?? []) : []), ...grids.flatMap((g) => gridNames(g.competitorsJson))];
  const unique: string[] = [];
  for (const name of names) {
    const clean = name.replace(/\s+/g, " ").trim();
    if (clean && !unique.some((u) => sameBusiness(u, clean))) unique.push(clean);
    if (unique.length >= MAX_KNOWN) break;
  }
  return unique;
}
