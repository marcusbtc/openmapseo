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
