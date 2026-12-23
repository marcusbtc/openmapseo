import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { db } from "@/platform/db/db";

export type BusinessWorld = Pick<TwoBusinesses, "accountId" | "main" | "second">;

export const domainOf = (profileId: string) => `own-${profileId}.example.com`;

export async function giveSites({ main, second }: Pick<BusinessWorld, "main" | "second">): Promise<void> {
  for (const id of [main, second]) await db.googleProfile.update({ where: { id }, data: { site: `https://${domainOf(id)}` } });
}
