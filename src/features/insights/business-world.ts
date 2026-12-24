import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import { linkToGoogle, locationOf } from "@/features/reviews/business-world";
import { db } from "@/platform/db/db";
import { isoDay, PERF } from "@/platform/google-business/performance-api";

const LOCATION = /\/locations\/([^/:]+)/;

function daysUntilToday(): { date: { year: number; month: number; day: number }; value: string }[] {
  return Array.from({ length: 40 }, (_, back) => {
    const [year = 0, month = 0, day = 0] = isoDay(new Date(Date.now() - back * 86_400_000)).split("-").map(Number);
    return { date: { year, month, day }, value: "10" };
  });
}

export function insightsPerLocation(asked: string[] = []): typeof fetch {
  return async (address) => {
    const url = String(address);
    const location = LOCATION.exec(url)?.[1];
    if (!url.startsWith(PERF) || !location) throw new Error(`unexpected request to ${url}`);
    asked.push(location);
    return Response.json(
      url.includes("searchkeywords")
        ? { searchKeywordsCounts: [{ searchKeyword: `search term of ${location}`, insightsValue: { value: "120" } }] }
        : { multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [{ dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: daysUntilToday() } }] }] },
    );
  };
}

export async function insightsOfBoth(world: Pick<TwoBusinesses, "accountId" | "main" | "second">): Promise<void> {
  await linkToGoogle(world);
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  for (const id of [world.main, world.second]) {
    const key = { accountId: world.accountId, location: locationOf(id) };
    await db.insightsDay.create({ data: { ...key, day: yesterday, mapsMobile: 10, calls: 1 } });
    await db.insightsMonth.create({ data: { ...key, month: yesterday.slice(0, 7), terms: 1, fetchedAt: new Date() } });
    await db.searchTermMonth.create({ data: { ...key, month: yesterday.slice(0, 7), term: `search term of ${id}`, impressions: 120 } });
  }
}
