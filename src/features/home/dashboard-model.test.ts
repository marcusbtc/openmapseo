import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { DayRow } from "@/features/insights/history";
import { dayPlus } from "@/platform/google-business/performance-api";

import { buildSteps, keywordMaps, performanceOf, rivalLines, type ReviewSummary, type StoredGrid } from "./dashboard-model";
import type { Wait } from "./model";

const day = (date: string, values: Partial<DayRow> = {}): DayRow => ({ day: date, searchMobile: 0, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 0, calls: 0, directions: 0, website: 0, messages: 0, bookings: 0, ...values });
const daysFrom = (first: string, count: number, values: (index: number) => Partial<DayRow>) => Array.from({ length: count }, (_, index) => day(dayPlus(first, index), values(index)));

describe("customers from Google on the home page", () => {
  it("compares the last 28 days with the 28 before", () => {
    const result = performanceOf(daysFrom("2026-10-01", 56, (index) => ({ searchMobile: 1, mapsMobile: index < 28 ? 1 : 2, calls: 1 })));
    const views = result?.metrics.find((item) => item.metric === "views");
    assert.deepEqual([result?.from, result?.to, result?.previousFrom, result?.previousTo], ["2026-10-29", "2026-11-25", "2026-10-01", "2026-10-28"]);
    assert.deepEqual([views?.now, views?.before, views?.change], [84, 56, 50]);
    assert.equal(views?.days.length, 28);
  });

  it("leaves out the last days Google has not reported yet", () => {
    const reported = daysFrom("2026-10-01", 56, () => ({ mapsMobile: 1 }));
    const result = performanceOf([...reported, day("2026-11-26"), day("2026-11-27")]);
    assert.equal(result?.to, "2026-11-25");
  });

  it("shows no change when the days before are not stored", () => {
    const result = performanceOf(daysFrom("2026-10-01", 40, () => ({ mapsMobile: 1 })));
    assert.deepEqual(result?.metrics.map((item) => [item.metric, item.before, item.change]), [["views", null, null], ["calls", null, null], ["directions", null, null], ["website", null, null]]);
  });

  it("adds bookings only for a business that has them", () => {
    const result = performanceOf(daysFrom("2026-10-01", 56, () => ({ mapsMobile: 1, bookings: 1 })));
    assert.deepEqual(result?.metrics.map((item) => item.metric), ["views", "calls", "directions", "website", "bookings"]);
  });

  it("has nothing to show without stored days", () => {
    assert.equal(performanceOf([]), null);
  });
});

const grid = (id: string, keyword: string, readAt: string, ranks: Array<number | null>, shape = "3"): StoredGrid => ({
  id,
  keyword,
  size: 3,
  level: "standard",
  shape,
  nearAverage: 4,
  readAt: new Date(readAt),
  points: ranks.map((rank, index) => ({ row: Math.floor(index / 3), column: index % 3, latitude: 0, longitude: 0, rank })),
});

describe("the map on the home page", () => {
  it("shows the newest scan of each keyword and the share before it", () => {
    const maps = keywordMaps([
      grid("c", "Cafe", "2026-12-20", [1, 2, 3, 4]),
      grid("b", "brunch", "2026-12-10", [12, null, 4, 1]),
      grid("a", "cafe", "2026-11-20", [1, 9, 9, 9]),
    ]);
    assert.deepEqual(maps.map((map) => [map.id, map.top3Percent, map.previous?.top3Percent ?? null]), [["c", 75, 25], ["b", 25, null]]);
    assert.deepEqual(maps[1]?.bands, { topo: 1, meio: 1, fundo: 1, fora: 1 });
  });

  it("does not compare scans of different shapes", () => {
    const maps = keywordMaps([grid("b", "cafe", "2026-12-20", [1, 2]), grid("a", "cafe", "2026-11-20", [1, 9], "5")]);
    assert.equal(maps[0]?.previous, null);
  });
});

describe("next steps on the home page", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const wait: Wait = { tipo: "item", priority: "alta", href: "/app/health", profileId: "a", perfil: "Cafe", item: "descricao", pontos: 10, falta: true };
  const reviews = (low: number): ReviewSummary => ({ waiting: 2, low, last30Days: 2, lines: [] });
  const kinds = (input: Partial<Parameters<typeof buildSteps>[0]>) => buildSteps({ waits: [wait], reviews: null, latestScan: now, hasRivals: true, now, ...input }).map((step) => step.kind);

  it("puts low reviews without a reply first, and good ones after the urgent fields", () => {
    assert.deepEqual(kinds({ reviews: reviews(1) }), ["reviews", "wait"]);
    assert.deepEqual(kinds({ reviews: reviews(0) }), ["wait", "reviews"]);
  });

  it("asks for a new scan only after 30 days, and never before the first one", () => {
    assert.deepEqual(kinds({ latestScan: new Date("2026-11-20T12:00:00Z") }), ["wait", "scan"]);
    assert.deepEqual(kinds({ latestScan: new Date("2026-12-10T12:00:00Z") }), ["wait"]);
    assert.deepEqual(kinds({ latestScan: null }), ["wait"]);
  });

  it("suggests competitors last", () => {
    assert.deepEqual(kinds({ hasRivals: false }), ["wait", "rivals"]);
  });
});

describe("competitors on the home page", () => {
  const rival = (name: string, rank: number | null) => ({ name, rank, rating: 4, reviewCount: 10 });

  it("places the business by its rank, and last when it does not appear", () => {
    const names = (rank: number | null) => rivalLines({ term: "cafe", you: rival("You", rank), competitors: [rival("A", 1), rival("B", 3)] }).lines.map((line) => line.name);
    assert.deepEqual(names(2), ["A", "You", "B"]);
    assert.deepEqual(names(null), ["A", "B", "You"]);
  });
});
