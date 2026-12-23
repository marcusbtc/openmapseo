import "server-only";

import { db } from "@/platform/db/db";

import type { BusinessPlace } from "./region";
import { businessForPage } from "./scoped-business";

type Place = BusinessPlace & { city: string | null };

const PLACE = { city: true, phone: true, address: true } as const;

export async function businessPlace(accountId: string, profileId: string | null): Promise<Place | null> {
  if (!profileId) return null;
  return db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: PLACE });
}

export async function chosenPlace(): Promise<(Place & { placeId: string | null }) | null> {
  const chosen = await businessForPage(undefined);
  return chosen.state === "found" ? db.googleProfile.findUnique({ where: { id: chosen.business.id }, select: { ...PLACE, placeId: true } }) : null;
}
