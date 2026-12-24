import "server-only";

import { parseProfile } from "@/features/health/health";
import { db } from "@/platform/db/db";

import { ownRating, type OwnRating, type ReadRating, type StoredRating } from "./own-rating";

const READINGS_TO_TRY = 5;

export async function latestReadRating(accountId: string, profileId: string, before?: Date): Promise<ReadRating | null> {
  const rows = await db.healthReading.findMany({
    where: { accountId, profileId, ...(before ? { readAt: { lt: before } } : {}) },
    orderBy: { readAt: "desc" },
    take: READINGS_TO_TRY,
    select: { readAt: true, profileJson: true },
  });
  for (const row of rows) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(row.profileJson);
    } catch {
      raw = null;
    }
    const parsed = parseProfile(raw);
    if (parsed.ok) return { readAt: row.readAt, googleRating: parsed.profile.googleRating, reviewCount: parsed.profile.reviewCount };
  }
  return null;
}

export async function knownOwnRating(accountId: string, profile: StoredRating & { id: string }, before?: Date): Promise<OwnRating> {
  return ownRating(profile, await latestReadRating(accountId, profile.id, before));
}

export async function knownRatingOf(accountId: string, profileId: string): Promise<OwnRating> {
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { id: true, ratingHundredths: true, reviewCount: true, updatedAt: true } });
  return profile ? knownOwnRating(accountId, profile) : { rating: null, reviewCount: null };
}
