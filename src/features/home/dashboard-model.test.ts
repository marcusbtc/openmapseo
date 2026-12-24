import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { HealthItem, IdItem } from "@/features/health/health";
import type { DayRow } from "@/features/insights/history";
import { dayPlus } from "@/platform/google-business/performance-api";

import { buildSteps, dayPart, healthTrend, keywordMaps, mapChange, performanceOf, type StoredGrid } from "./dashboard-model";
import type { ProfileHealth } from "./model";

const day = (date: string, values: Partial<DayRow> = {}): DayRow => ({ day: date, searchMobile: 0, searchDesktop: 0, mapsMobile: 0, mapsDesktop: 0, calls: 0, directions: 0, website: 0, messages: 0, bookings: 0, ...values });
const daysFrom = (first: string, count: number, values: (index: number) => Partial<DayRow>) => Array.from({ length: count }, (_, index) => day(dayPlus(first, index), values(index)));

describe("the greeting on the home page", () => {
  it("follows the hour of the day", () => {
    assert.deepEqual([0, 4, 5, 11, 12, 17, 18, 23].map(dayPart), ["evening", "evening", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
  });
});

describe("contacts and views on the home page", () => {
  it("adds every kind of contact and compares the last 28 days with the 28 before", () => {
    const result = performanceOf(daysFrom("2026-10-01", 56, (index) => ({ searchMobile: 1, mapsMobile: index < 28 ? 1 : 2, calls: 1, directions: 1, website: index < 28 ? 0 : 1 })));
    assert.deepEqual([result?.views.total, result?.views.change], [84, 28]);
    assert.deepEqual([result?.contacts.total, result?.contacts.change], [84, 28]);
    assert.equal(result?.views.line.length, 28);
  });

  it("leaves out the last days Google has not reported yet", () => {
    const reported = daysFrom("2026-10-01", 56, () => ({ mapsMobile: 1 }));
    assert.equal(performanceOf([...reported, day("2026-11-26"), day("2026-11-27")])?.views.total, 28);
  });

  it("shows no change when the days before are not stored", () => {
    assert.equal(performanceOf(daysFrom("2026-10-01", 40, () => ({ mapsMobile: 1 })))?.views.change, null);
  });

  it("draws only the days that are stored", () => {
    assert.deepEqual(performanceOf(daysFrom("2026-10-01", 3, (index) => ({ mapsMobile: index + 1 })))?.views.line, [1, 1.5, 2]);
  });

  it("has nothing to show without stored days", () => {
    assert.equal(performanceOf([]), null);
  });
});

const office = { latitude: -23.56, longitude: -46.65 };
const grid = (id: string, keyword: string, readAt: string, ranks: Array<number | null>, more: Partial<StoredGrid> = {}): StoredGrid => ({
  id,
  keyword,
  size: 3,
  level: "standard",
  shape: "3",
  spacing: 1_000,
  center: office,
  business: office,
  readAt: new Date(readAt),
  points: ranks.map((rank, index) => ({ row: Math.floor(index / 3), column: index % 3, latitude: 0, longitude: 0, rank })),
  ...more,
});

describe("the map on the home page", () => {
  it("shows the newest reading of each keyword, with the ones before it", () => {
    const maps = keywordMaps([
      grid("c", "Cafe", "2026-12-20", [1, 2, 3, 4]),
      grid("b", "brunch", "2026-12-10", [12, null, 4, 1]),
      grid("a", "cafe", "2026-11-20", [1, 9, 9, 9]),
    ]);
    assert.deepEqual(maps.map((map) => [map.keyword, map.readings.map((reading) => [reading.id, reading.top3Percent])]), [["Cafe", [["c", 75], ["a", 25]]], ["brunch", [["b", 25]]]]);
    assert.deepEqual(maps[1]?.readings[0].bands, { topo: 1, meio: 1, fundo: 1, fora: 1 });
    assert.deepEqual(mapChange(maps[0]!), { points: 50, since: new Date("2026-11-20") });
  });

  it("shows no change after a single reading", () => {
    assert.equal(mapChange(keywordMaps([grid("a", "cafe", "2026-12-20", [1])])[0]!), null);
  });

  it("does not compare grids of another shape or around another place", () => {
    const moved = { latitude: -23.5, longitude: -46.6 };
    const readingsBefore = (older: Partial<StoredGrid>) => keywordMaps([grid("b", "cafe", "2026-12-20", [1]), grid("a", "cafe", "2026-11-20", [9], older)])[0]?.readings.length;
    assert.equal(readingsBefore({}), 2);
    assert.equal(readingsBefore({ business: { latitude: -23.5601, longitude: -46.65 }, center: null }), 2);
    assert.equal(readingsBefore({ shape: "7" }), 1);
    assert.equal(readingsBefore({ center: moved }), 1);
  });
});

describe("the health card on the home page", () => {
  const reading = (id: string, score: number, readAt: string) => ({ id, score, readAt: new Date(readAt) });

  it("compares the last reading with the one before", () => {
    assert.equal(healthTrend([]), null);
    assert.deepEqual(healthTrend([reading("a", 70, "2026-11-24")]), { score: 70, change: null, line: [70] });
    assert.deepEqual(healthTrend([reading("a", 70, "2026-11-24"), reading("b", 76, "2026-12-22")]), { score: 76, change: { points: 6, since: new Date("2026-11-24") }, line: [70, 76] });
  });
});

describe("what comes after that on the home page", () => {
  const item = (id: IdItem, pointsLost: number) => ({ id, pointsLost, weight: 10, estado: pointsLost ? "falta" : "ok", detalhe: { chave: "x" } }) as HealthItem;
  const health = { nota: 76, items: [item("fotos", 4), item("telefone", 0), item("descricao", 10), item("site", 2)] } as unknown as ProfileHealth;

  it("puts the waiting reviews first, then credits and the two fixes worth the most", () => {
    const waiting = { count: 3, oldest: new Date("2026-12-18") };
    assert.deepEqual(buildSteps({ reviews: waiting, health, needsCredits: true }), [
      { kind: "reviews", waiting },
      { kind: "credits" },
      { kind: "fix", item: "descricao", points: 10, score: 76 },
      { kind: "fix", item: "fotos", points: 4, score: 76 },
    ]);
  });

  it("is empty when nothing waits", () => {
    assert.deepEqual(buildSteps({ reviews: null, health: null, needsCredits: false }), []);
  });
});
