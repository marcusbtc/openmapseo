import "server-only";

import { profilesFilter } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import type { BusinessPlace } from "./region";

export async function activeBusinessPlace(accountId: string | null): Promise<(BusinessPlace & { city: string | null }) | null> {
  if (!accountId) return null;
  return db.googleProfile.findFirst({
    where: { accountId, active: true, ...(await profilesFilter()) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { city: true, phone: true, address: true },
  });
}
