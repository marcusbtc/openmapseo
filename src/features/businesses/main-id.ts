import "server-only";

import { db } from "@/platform/db/db";

export const MAIN_FIRST = [{ favorite: "desc" as const }, { updatedAt: "desc" as const }, { id: "asc" as const }];

export async function mainBusinessId(accountId: string): Promise<string | null> {
  const main = await db.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true } });
  return main?.id ?? null;
}
