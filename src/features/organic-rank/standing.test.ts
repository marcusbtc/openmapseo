import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Device, RankRow } from "./read";
import { countZones, firstPageOf, focusOf, pageOf, rowsOfSetting, settingKey, settingsOf, standingOf, zoneOf } from "./standing";

const row = (keyword: string, rank: number | null, previous?: number | null, device: Device = "mobile"): RankRow => ({
  keyword: keyword,
  country: "US",
  device: device,
  current: { rank, url: null, title: null, ahead: [] },
  checkedAt: new Date("2026-12-20T12:00:00Z"),
  previous: previous,
  best: rank,
  history: [],
});

const names = (rows: readonly RankRow[]) => focusOf(rows).map((focus) => [focus.kind, focus.row.keyword]);

describe("steps of the Google results", () => {
  it("puts each position on its step and page", () => {
    assert.deepEqual([1, 3, 4, 10, 11, 20, 21, 50, null].map(zoneOf), ["top", "top", "first", "first", "second", "second", "far", "far", "missing"]);
    assert.deepEqual([1, 10, 11, 20, 21, 50].map(pageOf), [1, 1, 2, 2, 3, 5]);
  });

  it("counts the first page as the two highest steps", () => {
    const counts = countZones([1, 4, 10, 11, 40, null]);
    assert.deepEqual(counts, { top: 1, first: 2, second: 1, far: 1, missing: 1 });
    assert.equal(firstPageOf(counts), 3);
  });
});

describe("where the website stands", () => {
  it("compares the first page only for keywords read before", () => {
    const standing = standingOf([row("a", 2, 12), row("b", 11, 9), row("c", 5, 14), row("d", 7, 7), row("new", 1)]);
    assert.deepEqual(standing, { total: 5, firstPage: 4, gained: 1, rose: 2, dropped: 1, same: 1, average: 5.2 });
  });

  it("has no change after a single check, and counts a keyword still not found as the same", () => {
    assert.equal(standingOf([row("a", 2), row("b", null)]).gained, null);
    assert.equal(standingOf([row("a", null, null)]).same, 1);
  });
});

describe("country and device", () => {
  it("keeps the phone and the computer apart, best position first and not found last", () => {
    const rows = [row("z", null), row("b", 8), row("a", 2, undefined, "desktop"), row("c", 3)];
    assert.deepEqual(settingsOf(rows).map(settingKey), ["US-mobile", "US-desktop"]);
    assert.deepEqual(rowsOfSetting(rows, { country: "US", device: "mobile" }).map((item) => item.keyword), ["c", "b", "z"]);
  });
});

describe("where to start", () => {
  it("takes one keyword of each kind before repeating a kind", () => {
    const rows = [row("top", 1, 1), row("near", 11, 11), row("near too", 14, 22), row("fell", 32, 27), row("absent", null)];
    assert.deepEqual(names(rows), [["near", "near"], ["dropped", "fell"], ["missing", "absent"]]);
  });

  it("measures a keyword that left the list by the places it lost", () => {
    assert.deepEqual(names([row("edge", null, 48), row("fell", 32, 20)]), [["dropped", "fell"], ["left", "edge"]]);
    assert.deepEqual(names([row("gone", null, 4), row("fell", 32, 20)]), [["left", "gone"], ["dropped", "fell"]]);
  });

  it("lists a keyword once, ignores a one-place drop and stays empty when nothing needs work", () => {
    assert.deepEqual(names([row("both", 12, 5)]), [["near", "both"]]);
    assert.deepEqual(names([row("steady", 4, 3), row("top", 1)]), []);
  });
});
