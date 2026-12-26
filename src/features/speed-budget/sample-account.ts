import { twoBusinesses } from "@/features/businesses/action-test/fixtures";
import { competitorsOfBoth } from "@/features/competitors/business-world";
import { gridsOfBoth } from "@/features/grid/business-world";
import { rankingsOfBoth } from "@/features/organic-rank/business-world";
import { db } from "@/platform/db/db";

const MORE_BUSINESSES = 48;
const MORE_REVIEWS = 300;
const LOCATION = "locations/1";
const HOUR_MS = 3_600_000;

export async function sampleAccount(sessionToken: string): Promise<{ business: string }> {
  const world = await twoBusinesses();
  await gridsOfBoth(world);
  await competitorsOfBoth(world);
  await rankingsOfBoth(world);
  await db.googleProfile.createMany({ data: Array.from({ length: MORE_BUSINESSES }, (_, index) => ({ accountId: world.accountId, name: `Bakery ${index}`, city: "Asunción", source: "busca" })) });
  await db.googleProfile.update({ where: { id: world.main }, data: { googleLocation: LOCATION } });
  await db.profileReview.createMany({
    data: Array.from({ length: MORE_REVIEWS }, (_, index) => ({ accountId: world.accountId, location: LOCATION, reviewName: `${LOCATION}/reviews/more-${index}`, author: `Client ${index}`, stars: (index % 5) + 1, text: `Fresh bread, visit ${index}`, reviewedAt: new Date(Date.now() - index * HOUR_MS), syncedAt: new Date() })),
  });
  await db.authSession.create({ data: { token: sessionToken, userId: world.userId, expiresAt: new Date(Date.now() + HOUR_MS) } });
  return { business: world.main };
}
