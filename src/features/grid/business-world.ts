import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { db } from "@/platform/db/db";

const CENTER = { latitude: -16.6769539, longitude: -49.2754011 };

function pointsOf(size: number): string {
  return JSON.stringify(Array.from({ length: size * size }, (_, i) => ({ row: Math.floor(i / size), column: i % size, ...CENTER, rank: 2 })));
}

function addGrid(accountId: string, profileId: string, name: string, readAt: Date): Promise<{ id: string }> {
  const size = 3;
  return db.gridReading.create({
    data: {
      accountId,
      profileId,
      reference: `${name}-${profileId}`,
      keyword: `${name} of ${profileId}`,
      size,
      source: "real",
      ...CENTER,
      pointsJson: pointsOf(size),
      competitorsJson: JSON.stringify([{ key: `rival-${profileId}`, name: `Rival of ${profileId}`, category: null, rating: 4.5, reviews: 10, ranks: Array(size * size).fill(1) }]),
      average: 2,
      nearAverage: 2,
      inTop3: size * size,
      inTop20: size * size,
      total: size * size,
      readAt,
    },
    select: { id: true },
  });
}

export function addCampaign(accountId: string, profileId: string): Promise<{ id: string }> {
  return db.gridCampaign.create({
    data: { accountId, profileId, keywordsJson: JSON.stringify([`campaign keyword of ${profileId}`]), size: 7, frequency: "weekly", weekday: 1, hour: 9, nextAt: new Date("2027-01-04T12:00:00Z") },
    select: { id: true },
  });
}

export type GridWorld = Record<"main" | "second", { older: string; latest: string; campaign: string }>;

export async function gridsOfBoth({ accountId, main, second }: Pick<TwoBusinesses, "accountId" | "main" | "second">): Promise<GridWorld> {
  const of = async (profileId: string) => ({
    older: (await addGrid(accountId, profileId, "older scan", new Date("2027-01-02T12:00:00Z"))).id,
    latest: (await addGrid(accountId, profileId, "latest scan", new Date("2027-01-03T12:00:00Z"))).id,
    campaign: (await addCampaign(accountId, profileId)).id,
  });
  return { main: await of(main), second: await of(second) };
}
