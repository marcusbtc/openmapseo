import "server-only";

import { profilesFilter } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import type { BusinessPlace } from "./region";

type Place = BusinessPlace & { city: string | null };

const PLACE = { city: true, phone: true, address: true } as const;

export async function businessPlace(accountId: string, profileId: string | null): Promise<Place | null> {
  if (!profileId) return null;
  return db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: PLACE });
}

export async function activeBusinessPlace(accountId: string | null): Promise<Place | null> {
  if (!accountId) return null;
  return db.googleProfile.findFirst({
    where: { accountId, active: true, ...(await profilesFilter()) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: PLACE,
  });
}
