import "server-only";

import { db } from "@/platform/db/db";

export async function firstScreenPath(accountId: string): Promise<"/app" | "/setup/business"> {
  const profiles = await db.googleProfile.count({ where: { accountId, active: true } });
  return profiles > 0 ? "/app" : "/setup/business";
}
