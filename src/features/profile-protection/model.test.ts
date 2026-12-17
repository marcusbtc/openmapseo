import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";

import { AUTO_RESTORE_DAILY_CAP, differences, monthlyCredits, nextPeriod, PERIOD_MS, priceItemFor, restoresLeft, upgradeCost } from "./model";

const SAVED = { billing: process.env.BILLING, percent: process.env.CREDIT_DISCOUNT_PERCENT, until: process.env.CREDIT_DISCOUNT_UNTIL };

afterEach(() => {
  for (const [name, value] of [["BILLING", SAVED.billing], ["CREDIT_DISCOUNT_PERCENT", SAVED.percent], ["CREDIT_DISCOUNT_UNTIL", SAVED.until]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("profile protection: prices", () => {
  it("uses the two monthly items of the price list", () => {
    delete process.env.CREDIT_DISCOUNT_PERCENT;
    delete process.env.BILLING;
    assert.equal(priceItemFor(false), "monitorMes");
    assert.equal(priceItemFor(true), "protecaoMes");
    assert.equal(monthlyCredits(false), CURRENT_PRICE.monitorMes);
    assert.equal(monthlyCredits(true), CURRENT_PRICE.protecaoMes);
  });

  it("follows the launch discount and billing off", () => {
    process.env.CREDIT_DISCOUNT_PERCENT = "50";
    process.env.CREDIT_DISCOUNT_UNTIL = "2999-01-01";
    assert.equal(monthlyCredits(false), Math.ceil(CURRENT_PRICE.monitorMes / 2));
    process.env.BILLING = "off";
    assert.equal(monthlyCredits(true), 0);
  });

  it("charges only the difference to add automatic restore inside a paid period", () => {
    delete process.env.CREDIT_DISCOUNT_PERCENT;
    assert.equal(upgradeCost(true, CURRENT_PRICE.monitorMes, "monitorMes"), CURRENT_PRICE.protecaoMes - CURRENT_PRICE.monitorMes);
    assert.equal(upgradeCost(true, CURRENT_PRICE.protecaoMes, "protecaoMes"), 0);
    assert.equal(upgradeCost(false, 0, "monitorMes"), 0);
  });
});

describe("profile protection: periods and caps", () => {
  const now = new Date("2026-12-16T12:00:00.000Z");

  it("starts a period now when turned on, and right after the last one when renewed", () => {
    assert.equal(nextPeriod("p", new Date(now.getTime() + 1000), now, true), null);
    const fresh = nextPeriod("p", null, now, false)!;
    assert.equal(fresh.start.getTime(), now.getTime());
    assert.equal(fresh.end.getTime() - fresh.start.getTime(), PERIOD_MS);
    const ended = new Date(now.getTime() - 3_600_000);
    assert.equal(nextPeriod("p", ended, now, true)!.start.getTime(), ended.getTime());
    assert.equal(nextPeriod("p", ended, now, false)!.start.getTime(), now.getTime());
    assert.equal(nextPeriod("p", ended, now, true)!.reference, `protection:p:${ended.toISOString()}`);
  });

  it("counts automatic restores per UTC day", () => {
    assert.equal(restoresLeft(null, 0, now), AUTO_RESTORE_DAILY_CAP);
    assert.equal(restoresLeft("2026-12-16", 4, now), AUTO_RESTORE_DAILY_CAP - 4);
    assert.equal(restoresLeft("2026-12-16", 9, now), 0);
    assert.equal(restoresLeft("2026-12-15", 9, now), AUTO_RESTORE_DAILY_CAP);
  });

  it("skips attributes when Google did not answer them", () => {
    const live = { values: { title: "A", attributes: null }, google: {}, googleFields: [], pendingFields: [], attributesRead: false };
    assert.deepEqual(differences({ title: "A", attributes: [{ name: "attributes/x", values: [true] }] }, live), []);
    assert.deepEqual(differences({ title: "B" }, live), [{ field: "title", source: "manager", after: "A" }]);
  });
});
