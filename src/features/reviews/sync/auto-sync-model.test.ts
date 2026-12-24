import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AUTO_SYNC_DEFAULT, AUTO_SYNC_FREQUENCIES, autoSyncDue, autoSyncFreshMs, lastSyncedAt, nextAutoSyncAt, readFrequency, reviewsToAlert, storedFrequency } from "./auto-sync-model";

const HOUR = 3_600_000;
const at = (iso: string) => new Date(iso);

describe("review auto-sync setting", () => {
  it("offers off, every 6 hours and daily, and defaults to every 6 hours", () => {
    assert.deepEqual([...AUTO_SYNC_FREQUENCIES], ["off", "every_6_hours", "daily"]);
    assert.equal(AUTO_SYNC_DEFAULT, "every_6_hours");
    assert.equal(storedFrequency(null), "every_6_hours");
    assert.equal(storedFrequency("weekly"), "every_6_hours");
    assert.equal(storedFrequency("daily"), "daily");
  });

  it("reads only the three known values", () => {
    assert.equal(readFrequency("off"), "off");
    assert.equal(readFrequency("every_6_hours"), "every_6_hours");
    assert.equal(readFrequency("daily"), "daily");
    assert.equal(readFrequency("hourly"), null);
    assert.equal(readFrequency(6), null);
  });

  it("is due on the first run, then once the interval has passed, with a few minutes of slack for the hourly cron", () => {
    const now = at("2027-01-10T12:07:00Z");
    assert.equal(autoSyncDue("every_6_hours", null, now), true);
    assert.equal(autoSyncDue("every_6_hours", new Date(now.getTime() - 5 * HOUR), now), false);
    assert.equal(autoSyncDue("every_6_hours", at("2027-01-10T06:07:40Z"), now), true);
    assert.equal(autoSyncDue("daily", new Date(now.getTime() - 7 * HOUR), now), false);
    assert.equal(autoSyncDue("daily", new Date(now.getTime() - 24 * HOUR), now), true);
  });

  it("treats a profile fetched within the interval, by hand or by the last run, as fresh", () => {
    assert.equal(autoSyncFreshMs("every_6_hours"), 6 * HOUR - 10 * 60_000);
    assert.equal(autoSyncFreshMs("daily"), 24 * HOUR - 10 * 60_000);
    assert.equal(autoSyncFreshMs("off"), undefined);
  });

  it("is never due when off", () => {
    assert.equal(autoSyncDue("off", null, at("2027-01-10T12:00:00Z")), false);
    assert.equal(nextAutoSyncAt("off", null, at("2027-01-10T12:00:00Z")), null);
  });

  it("says when the next run is", () => {
    const now = at("2027-01-10T12:00:00Z");
    assert.deepEqual(nextAutoSyncAt("every_6_hours", null, now), now);
    assert.deepEqual(nextAutoSyncAt("every_6_hours", at("2027-01-10T10:00:00Z"), now), at("2027-01-10T16:00:00Z"));
    assert.deepEqual(nextAutoSyncAt("daily", at("2027-01-10T10:00:00Z"), now), at("2027-01-11T10:00:00Z"));
    assert.deepEqual(nextAutoSyncAt("every_6_hours", at("2027-01-10T01:00:00Z"), now), now);
  });

  it("takes the latest fetch among the given locations as the last sync", () => {
    const marks = new Map([
      ["a", { lastSyncAt: at("2027-01-10T08:00:00Z") }],
      ["b", { lastSyncAt: at("2027-01-10T11:00:00Z") }],
      ["c", { lastSyncAt: null }],
      ["hidden", { lastSyncAt: at("2027-01-10T11:30:00Z") }],
    ]);
    assert.deepEqual(lastSyncedAt(marks, ["a", "b", "c"]), at("2027-01-10T11:00:00Z"));
    assert.equal(lastSyncedAt(marks, ["c"]), null);
    assert.equal(lastSyncedAt(marks, []), null);
  });
});

describe("which new reviews raise an alert", () => {
  const review = (id: string, day: string) => ({ id: `accounts/1/locations/2/reviews/${id}`, autor: "Ana", estrelas: 5, texto: "", criadaEm: `${day}T10:00:00Z`, respostaGoogle: null });

  it("raises none on the first fetch of a location, so an old backlog does not flood the alerts", () => {
    assert.deepEqual(reviewsToAlert([review("r1", "2027-01-10")], null), []);
  });

  it("raises the reviews written since the day before the previous fetch", () => {
    const previous = at("2027-01-10T06:00:00Z");
    const fresh = review("r2", "2027-01-10");
    const lateListed = review("r3", "2027-01-09");
    const old = review("r4", "2026-11-02");
    assert.deepEqual(reviewsToAlert([fresh, lateListed, old], previous).map((r) => r.id), [fresh.id, lateListed.id]);
  });
});
