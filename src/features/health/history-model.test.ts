import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { auditProfile, parseProfile, rawSampleProfile } from "./health";
import { compareReadings, healthHref, historyChange, readingParam, storedReading } from "./history-model";

const row = (id: string, profile: unknown, score = 50, readAt = new Date("2026-12-01T12:00:00Z")) => ({ id, readAt, score, profileJson: typeof profile === "string" ? profile : JSON.stringify(profile) });

describe("a stored health reading", () => {
  it("opens a reading in the current shape with every check and its points", () => {
    const reading = storedReading(row("a", rawSampleProfile));
    const parsed = parseProfile(rawSampleProfile);
    assert.ok(parsed.ok);
    assert.equal(reading.score, auditProfile(parsed.profile).score);
    assert.deepEqual(reading.missing, []);
    assert.equal(reading.unreadable, false);
    assert.equal(reading.checks.fotos, "parcial");
    assert.equal(reading.checks.servicos, "falta");
    assert.equal(typeof reading.lost.fotos, "number");
  });

  it("opens an older shape, keeps the checks it can rate and names the ones that were not stored", () => {
    const { services: _services, attributes: _attributes, ...older } = rawSampleProfile;
    const reading = storedReading(row("b", older, 61));
    assert.equal(reading.profile, null);
    assert.equal(reading.score, 61);
    assert.deepEqual(reading.missing, ["servicos", "atributos"]);
    assert.equal(reading.checks.servicos, undefined);
    assert.equal(reading.checks.telefone, "ok");
    assert.deepEqual(reading.lost, {});
  });

  it("opens unreadable data with only the stored score and every check named as missing", () => {
    const reading = storedReading(row("c", "{not json", 40));
    assert.equal(reading.unreadable, true);
    assert.equal(reading.score, 40);
    assert.equal(reading.missing.length, 11);
    assert.deepEqual(reading.checks, {});
  });

  it("keeps an unknown claim as unknown instead of guessing it", () => {
    const reading = storedReading(row("d", { ...rawSampleProfile, claimed: null }));
    assert.equal(reading.checks.reivindicado, "unknown");
    assert.deepEqual(reading.missing, []);
  });
});

describe("comparing two readings", () => {
  const before = storedReading(row("old", { ...rawSampleProfile, phone: null, photoCount: 12 }, 0, new Date("2026-11-01T12:00:00Z")));
  const after = storedReading(row("new", { ...rawSampleProfile, services: ["Banho", "Tosa", "Hotel"] }, 0, new Date("2026-12-01T12:00:00Z")));

  it("shows the score, the points gained and lost and each check that changed", () => {
    const result = compareReadings(before, after);
    assert.equal(result.delta, after.score - before.score);
    assert.deepEqual(result.changed.map((c) => [c.id, c.before, c.after]), [["telefone", "falta", "ok"], ["fotos", "ok", "parcial"], ["servicos", "falta", "ok"]]);
    assert.ok(result.gained !== null && result.gained > 0);
    assert.ok(result.lost !== null && result.lost > 0);
    assert.equal(result.gained! - result.lost!, result.delta);
    assert.equal(result.unchanged.length, 8);
    assert.deepEqual(result.notCompared, []);
  });

  it("keeps the points gained and lost equal to the score change when rounding drops a point", () => {
    const unclaimed = { ...rawSampleProfile, claimed: null };
    const result = compareReadings(storedReading(row("old", { ...unclaimed, attributes: ["Wi-Fi"] })), storedReading(row("new", unclaimed)));
    assert.deepEqual(result.changed.map((c) => c.id), ["atributos"]);
    assert.equal(result.gained! - result.lost!, result.delta);
    assert.ok(result.gained! >= 0 && result.lost! >= 0);
  });

  it("does not count points or changes for checks that one reading did not store", () => {
    const { services: _services, ...older } = rawSampleProfile;
    const old = storedReading(row("old", older, 70));
    const result = compareReadings(old, after);
    assert.equal(result.gained, null);
    assert.equal(result.lost, null);
    assert.deepEqual(result.notCompared, ["servicos"]);
    assert.equal(result.changed.some((c) => c.id === "servicos"), false);
  });

  it("says what changed since the reading before", () => {
    assert.deepEqual(historyChange(after, before), { delta: after.score - before.score, changed: ["telefone", "fotos", "servicos"] });
    assert.deepEqual(historyChange(after, null), { delta: null, changed: null });
    assert.deepEqual(historyChange(after, storedReading(row("x", "{", 10))), { delta: after.score - 10, changed: null });
  });
});

describe("the address of a reading", () => {
  it("accepts one id and refuses lists or empty values", () => {
    assert.equal(readingParam("abc"), "abc");
    assert.equal(readingParam(undefined), undefined);
    assert.equal(readingParam(["a", "b"]), null);
    assert.equal(readingParam(""), null);
  });

  it("keeps the business only when the page named it", () => {
    assert.equal(healthHref({ reading: "r1" }), "/app/health?reading=r1");
    assert.equal(healthHref({ business: "b1", reading: "r1" }), "/app/health?business=b1&reading=r1");
    assert.equal(healthHref({ business: "b1", from: "r1", to: "r2" }), "/app/health?business=b1&from=r1&to=r2");
    assert.equal(healthHref({ page: 1 }), "/app/health");
    assert.equal(healthHref({ page: 3 }), "/app/health?page=3");
  });
});
