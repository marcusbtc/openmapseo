import "server-only";

import { db } from "@/platform/db/db";

import type { BusinessPlace } from "./region";

type Place = BusinessPlace & { city: string | null; placeId: string | null };

const PLACE = { city: true, phone: true, address: true, placeId: true } as const;

export async function businessPlace(accountId: string, profileId: string | null): Promise<Place | null> {
  if (!profileId) return null;
  return db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: PLACE });
}
