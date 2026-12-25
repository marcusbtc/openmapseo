import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { METRICAS, type Serie } from "@/platform/google-business/performance-api";

import { completeMonths, coverage, daysFromSeries, googleFloor, mergeSeries, monthsBetween, seriesFromDays, trendingTerms } from "./history";

function series(values: Record<string, Partial<Record<(typeof METRICAS)[number], number>>>): Serie {
  const s = Object.fromEntries(METRICAS.map((m) => [m, new Map<string, number>()])) as Serie;
  for (const [day, metrics] of Object.entries(values)) for (const [m, v] of Object.entries(metrics)) s[m as (typeof METRICAS)[number]].set(day, v);
  return s;
}

describe("stored insights days", () => {
  it("turn a Google series into one row per day up to the last full day, and back", () => {
    const s = series({
      "2026-12-15": { BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 10, CALL_CLICKS: 2 },
      "2026-12-16": { BUSINESS_IMPRESSIONS_DESKTOP_MAPS: 4, BUSINESS_BOOKINGS: 1 },
      "2026-12-18": { BUSINESS_IMPRESSIONS_MOBILE_SEARCH: 99 },
    });
    const rows = daysFromSeries(s, "2026-12-17");
    assert.deepEqual(rows, [
      { day: "2026-12-15", searchMobile: 10, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 0, calls: 2, directions: 0, website: 0, messages: 0, bookings: 0 },
      { day: "2026-12-16", searchMobile: 0, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 4, calls: 0, directions: 0, website: 0, messages: 0, bookings: 1 },
    ]);
    const back = seriesFromDays(rows);
    assert.equal(back.BUSINESS_IMPRESSIONS_MOBILE_SEARCH.get("2026-12-15"), 10);
    assert.equal(back.BUSINESS_BOOKINGS.get("2026-12-16"), 1);
    assert.equal(back.CALL_CLICKS.get("2026-12-16"), 0);
  });

  it("keeps the stored days Google no longer has and lets a fresh read win where both have the day", () => {
    const stored = series({ "2025-01-10": { CALL_CLICKS: 3 }, "2026-12-01": { CALL_CLICKS: 1 } });
    const live = series({ "2026-12-01": { CALL_CLICKS: 5 }, "2026-12-02": { CALL_CLICKS: 2 } });
    const merged = mergeSeries(stored, live);
    assert.deepEqual([...merged.CALL_CLICKS.entries()].sort(), [["2025-01-10", 3], ["2026-12-01", 5], ["2026-12-02", 2]]);
  });
});

describe("history coverage", () => {
  const window = { start: "2025-12-18", previousStart: "2024-12-18" };

  it("is complete when stored days or Google reach back to the start of both periods", () => {
    assert.deepEqual(coverage("2024-01-01", "2025-07-01", window), { since: "2024-01-01", from: "2024-01-01", complete: true, previousComplete: true });
  });

  it("says the period starts before the data when neither reaches its first day", () => {
    assert.deepEqual(coverage(null, "2026-01-05", window), { since: null, from: "2026-01-05", complete: false, previousComplete: false });
    assert.deepEqual(coverage("2025-06-01", "2025-07-01", window), { since: "2025-06-01", from: "2025-06-01", complete: true, previousComplete: false });
  });

  it("puts the Google floor about 18 months back", () => {
    assert.equal(googleFloor(new Date("2026-12-18T12:00:00Z")), "2025-06-26");
  });
});

describe("search term months", () => {
  it("lists the last full months, oldest first", () => {
    assert.deepEqual(completeMonths(new Date("2026-03-05T12:00:00Z"), 4), ["2025-11", "2025-12", "2026-01", "2026-02"]);
    assert.deepEqual(monthsBetween("2025-11", "2026-02"), ["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("compare the last 3 full months with the 3 before to find rising and falling terms", () => {
    const today = new Date("2026-07-10T12:00:00Z");
    const row = (month: string, term: string, impressions: number | null, below: number | null = null) => ({ month, term, impressions, below });
    const rows = [
      row("2026-01", "bakery", 100),
      row("2026-02", "bakery", 100),
      row("2026-03", "bakery", 100),
      row("2026-04", "bakery", 50),
      row("2026-05", "bakery", 40),
      row("2026-06", "bakery", 10),
      row("2026-01", "croissant", null, 15),
      row("2026-04", "croissant", 30),
      row("2026-05", "croissant", 60),
      row("2026-06", "croissant", 90),
      row("2026-02", "coffee", 20),
      row("2026-06", "coffee", 20),
      row("2025-12", "old", 999),
    ];
    const fetched = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
    const trends = trendingTerms(rows, fetched, today);
    assert.deepEqual(trends.recent, { from: "2026-04", to: "2026-06" });
    assert.deepEqual(trends.before, { from: "2026-01", to: "2026-03" });
    assert.equal(trends.ready, true);
    assert.deepEqual(trends.rising, [{ term: "croissant", recent: 180, before: 0, change: 180, percent: null }]);
    assert.deepEqual(trends.falling, [{ term: "bakery", recent: 100, before: 300, change: -200, percent: -66.7 }]);
  });

  it("is not ready until all six months were read", () => {
    const trends = trendingTerms([], ["2026-05", "2026-06"], new Date("2026-07-10T12:00:00Z"));
    assert.equal(trends.ready, false);
    assert.equal(trends.missing, 4);
    assert.deepEqual([trends.rising, trends.falling], [[], []]);
  });
});
