import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { gridCost, squareOffsets, type PinOffset } from "@/features/grid/model";

import {
  ATTEMPTS_MAX,
  campaignCost,
  decideRun,
  fairOrder,
  firstSlot,
  readCampaignInput,
  readKeywords,
  retryDelayMs,
  runKey,
  slotAfter,
  readSummary,
  summarizeSlot,
  zonedParts,
  zonedWeekday,
  type CampaignSchedule,
} from "./model";
import { gridMetrics } from "@/features/grid/metrics";

const SAVED = { billing: process.env.BILLING, percent: process.env.CREDIT_DISCOUNT_PERCENT, until: process.env.CREDIT_DISCOUNT_UNTIL };

beforeEach(() => {
  delete process.env.BILLING;
  delete process.env.CREDIT_DISCOUNT_PERCENT;
  delete process.env.CREDIT_DISCOUNT_UNTIL;
});

afterEach(() => {
  for (const [name, value] of [["BILLING", SAVED.billing], ["CREDIT_DISCOUNT_PERCENT", SAVED.percent], ["CREDIT_DISCOUNT_UNTIL", SAVED.until]] as const) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

const SAO_PAULO = "America/Sao_Paulo";

describe("campaign cost", () => {
  it("is the grid cost of the shape and level times the keywords", () => {
    const square = { size: 3, pins: null, level: "standard" as const };
    assert.deepEqual([campaignCost(square, 1, "weekly").perGrid, campaignCost(square, 2, "weekly").perRun], [3, 6]);
    assert.equal(campaignCost({ size: 7, pins: null, level: "standard" }, 5, "monthly").perRun, 5 * 17);
    assert.equal(campaignCost({ size: 7, pins: null, level: "premium" }, 3, "monthly").perRun, 3 * 98);
    assert.equal(campaignCost({ size: 7, pins: null, level: "ultra" }, 2, "monthly").perRun, 2 * 196);
  });

  it("follows the custom pins, not the square, and ignores the spacing", () => {
    const pins: PinOffset[] = [[-1, 0], [0, -1], [0, 0], [0, 1], [1, 0]];
    const cross = campaignCost({ size: 3, pins, level: "standard" }, 4, "weekly");
    assert.equal(cross.pins, 5);
    assert.equal(cross.perGrid, gridCost("standard", 5));
    assert.equal(cross.perGrid, 2);
    assert.equal(campaignCost({ size: 3, pins, level: "ultra" }, 1, "weekly").perGrid, 20);
    const ringed = squareOffsets(9).filter(([row, column]) => Math.max(Math.abs(row), Math.abs(column)) !== 3);
    assert.equal(campaignCost({ size: 9, pins: ringed, level: "premium" }, 1, "weekly").perGrid, 2 * ringed.length);
  });

  it("estimates the month from the frequency and rounds up", () => {
    const shape = { size: 3, pins: null, level: "standard" as const };
    assert.equal(campaignCost(shape, 2, "weekly").perMonth, Math.ceil((6 * 52) / 12));
    assert.equal(campaignCost(shape, 2, "biweekly").perMonth, 13);
    assert.equal(campaignCost(shape, 2, "monthly").perMonth, 6);
  });

  it("applies the running discount to the quote and keeps the regular price", () => {
    process.env.CREDIT_DISCOUNT_PERCENT = "50";
    process.env.CREDIT_DISCOUNT_UNTIL = "2999-12-31";
    const cost = campaignCost({ size: 7, pins: null, level: "standard" }, 2, "weekly");
    assert.equal(cost.perGrid, 9);
    assert.equal(cost.perRun, 18);
    assert.equal(cost.regularPerRun, 34);
  });

  it("is zero when billing is off", () => {
    process.env.BILLING = "off";
    assert.equal(campaignCost({ size: 15, pins: null, level: "ultra" }, 20, "weekly").perRun, 0);
  });
});

describe("campaign input", () => {
  const base = { keywords: ["dentist"], size: 3, frequency: "weekly", weekday: "monday", hour: 9 };

  it("reads 1 to 20 unique keywords", () => {
    assert.deepEqual(readKeywords(" dentist \n\nDentist\nkids  dentist\n"), ["dentist", "kids dentist"]);
    assert.equal(readCampaignInput({ ...base, keywords: [] }), "keywords");
    assert.equal(readCampaignInput({ ...base, keywords: Array.from({ length: 21 }, (_, i) => `k${i}`) }), "too_many_keywords");
    const ok = readCampaignInput({ ...base, keywords: Array.from({ length: 20 }, (_, i) => `k${i}`) });
    assert.ok(typeof ok !== "string" && ok.keywords.length === 20);
  });

  it("keeps the level, spacing and pins of the grid run", () => {
    const parsed = readCampaignInput({ ...base, level: "premium", spacingKm: 2, pins: [[0, 0], [1, 1]] });
    assert.ok(typeof parsed !== "string");
    assert.equal(parsed.shape.level, "premium");
    assert.equal(parsed.shape.spacing, 2000);
    assert.deepEqual(parsed.shape.pins, [[0, 0], [1, 1]]);
    assert.equal(parsed.shape.size, 3);
    assert.equal(readCampaignInput({ ...base, level: "turbo" }), "level");
    assert.equal(readCampaignInput({ ...base, spacingKm: 3 }), "shape");
    assert.equal(readCampaignInput({ ...base, pins: [[1, 1]] }), "shape");
  });

  it("keeps a moved grid centre, or none for the business pin", () => {
    const parsed = readCampaignInput({ ...base, center: { latitude: -16.65, longitude: -49.26 } });
    assert.ok(typeof parsed !== "string");
    assert.deepEqual(parsed.center, { latitude: -16.65, longitude: -49.26 });
    const plain = readCampaignInput(base);
    assert.ok(typeof plain !== "string");
    assert.equal(plain.center, null);
    assert.equal(readCampaignInput({ ...base, center: { latitude: 99, longitude: 0 } }), "center");
    assert.equal(readCampaignInput({ ...base, center: "here" }), "center");
  });

  it("checks the schedule", () => {
    assert.equal(readCampaignInput({ ...base, frequency: "daily" }), "frequency");
    assert.equal(readCampaignInput({ ...base, weekday: "funday" }), "weekday");
    assert.equal(readCampaignInput({ ...base, hour: 24 }), "hour");
    assert.equal(readCampaignInput({ ...base, timeZone: "Mars/Olympus" }), "time_zone");
    const parsed = readCampaignInput({ ...base, weekday: 3, timeZone: "Europe/Lisbon" });
    assert.ok(typeof parsed !== "string");
    assert.deepEqual(parsed.schedule, { frequency: "weekly", weekday: 3, hour: 9, timeZone: "Europe/Lisbon" });
  });
});

describe("campaign slots", () => {
  const weekly: CampaignSchedule = { frequency: "weekly", weekday: 1, hour: 9, timeZone: SAO_PAULO };

  it("puts the first weekly slot on the next chosen weekday and hour in the time zone", () => {
    const now = new Date("2026-12-16T15:00:00Z");
    const slot = firstSlot(weekly, now);
    assert.equal(slot.toISOString(), "2026-12-21T12:00:00.000Z");
    assert.equal(zonedWeekday(slot, SAO_PAULO), 1);
    assert.equal(zonedParts(slot, SAO_PAULO).hour, 9);
  });

  it("steps one or two weeks after a slot and skips missed ones", () => {
    const slot = new Date("2026-12-21T12:00:00Z");
    assert.equal(slotAfter(weekly, slot, slot).toISOString(), "2026-12-28T12:00:00.000Z");
    assert.equal(slotAfter({ ...weekly, frequency: "biweekly" }, slot, slot).toISOString(), "2027-01-04T12:00:00.000Z");
    assert.equal(slotAfter(weekly, slot, new Date("2027-01-10T00:00:00Z")).toISOString(), "2027-01-11T12:00:00.000Z");
  });

  it("runs monthly on the first chosen weekday of the next month", () => {
    const monthly: CampaignSchedule = { ...weekly, frequency: "monthly", weekday: 2 };
    const now = new Date("2026-12-16T15:00:00Z");
    assert.equal(firstSlot(monthly, now).toISOString(), "2027-01-05T12:00:00.000Z");
    assert.equal(slotAfter(monthly, new Date("2027-01-05T12:00:00Z"), new Date("2027-01-05T12:00:00Z")).toISOString(), "2027-02-02T12:00:00.000Z");
  });

  it("keeps the local hour across a daylight saving change", () => {
    const newYork: CampaignSchedule = { frequency: "weekly", weekday: 0, hour: 9, timeZone: "America/New_York" };
    const before = firstSlot(newYork, new Date("2026-03-02T00:00:00Z"));
    const after = slotAfter(newYork, before, before);
    assert.equal(before.toISOString(), "2026-03-08T13:00:00.000Z");
    assert.equal(after.toISOString(), "2026-03-15T13:00:00.000Z");
    assert.equal(zonedParts(after, "America/New_York").hour, 9);
    const fall = slotAfter(newYork, new Date("2026-10-25T13:00:00Z"), new Date("2026-10-25T13:00:00Z"));
    assert.equal(fall.toISOString(), "2026-11-01T14:00:00.000Z");
  });
});

describe("scheduler rules", () => {
  it("orders the queue round robin across accounts", () => {
    const items = [
      { id: "a1", accountId: "a" },
      { id: "a2", accountId: "a" },
      { id: "a3", accountId: "a" },
      { id: "b1", accountId: "b" },
      { id: "c1", accountId: "c" },
      { id: "c2", accountId: "c" },
    ];
    assert.deepEqual(fairOrder(items).map((item) => item.id), ["a1", "b1", "c1", "a2", "c2", "a3"]);
  });

  it("retries a data source error with a growing wait, then gives up", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const first = decideRun({ ok: false, codigo: "api" }, 1, now);
    const second = decideRun({ ok: false, codigo: "api" }, 2, now);
    assert.equal(first.status, "pending");
    assert.equal(second.status, "pending");
    assert.ok(first.status === "pending" && second.status === "pending" && second.readyAt > first.readyAt);
    assert.equal(retryDelayMs(1), 15 * 60_000);
    assert.equal(retryDelayMs(10), 6 * 60 * 60_000);
    assert.equal(decideRun({ ok: false, codigo: "api" }, ATTEMPTS_MAX, now).status, "failed");
    assert.equal(decideRun({ ok: false, codigo: "saldo" }, 1, now).status, "skipped_balance");
    assert.equal(decideRun({ ok: false, codigo: "nao_achou" }, 1, now).status, "failed");
    assert.deepEqual(decideRun({ ok: true, id: "g1", charged: 3 }, 1, now), { status: "done", gridReadingId: "g1", credits: 3 });
  });

  it("gives each attempt its own grid key", () => {
    assert.notEqual(runKey("run1", 1), runKey("run1", 2));
    assert.match(runKey("cmx0123456789abcdefghijkl", 12), /^[A-Za-z0-9_-]{8,64}$/);
  });

  it("summarizes a run over every pin of its grids", () => {
    const at = new Date("2026-12-16T12:00:00Z");
    const done = { status: "done", credits: 3, finishedAt: at };
    const result = summarizeSlot(at, [
      { ...done, average: 2, inTop3: 9, total: 9 },
      { ...done, average: 11, inTop3: 0, total: 9 },
    ]);
    assert.equal(result.status, "ok");
    assert.equal(result.summary.average, 6.5);
    assert.equal(result.summary.top3Percent, 50);
    assert.equal(result.summary.credits, 6);
    assert.equal(summarizeSlot(at, [{ status: "skipped_balance", credits: 0, average: null, inTop3: null, total: null, finishedAt: at }]).status, "balance");
    assert.equal(summarizeSlot(at, [{ ...done, average: 2, inTop3: 9, total: 9 }, { status: "pending", credits: 0, average: null, inTop3: null, total: null, finishedAt: null }]).status, "running");
    assert.equal(summarizeSlot(at, [{ ...done, average: 2, inTop3: 9, total: 9 }, { status: "failed", credits: 0, average: null, inTop3: null, total: null, finishedAt: at }]).status, "partial");
  });

  it("adds ARP, ATRP and SoLV over every pin of the run, from each grid's own pins", () => {
    const at = new Date("2026-12-14T12:00:00Z");
    const done = { status: "done", credits: 3, finishedAt: at };
    const first = gridMetrics([1, 2, null, 4].map((rank) => ({ rank })), 20);
    const second = gridMetrics([null, null, 3, 10].map((rank) => ({ rank })), 20);
    const result = summarizeSlot(at, [
      { ...done, average: first.atrp, inTop3: first.inTop3, total: 4, metrics: first },
      { ...done, average: second.atrp, inTop3: second.inTop3, total: 4, metrics: second },
    ]);
    assert.equal(result.summary.depth, 20);
    assert.equal(result.summary.arp, 4);
    assert.equal(result.summary.atrp, 10.4);
    assert.equal(result.summary.solv, 38);
    const none = summarizeSlot(at, [{ status: "failed", credits: 0, average: null, inTop3: null, total: null, finishedAt: at }]).summary;
    assert.deepEqual([none.arp, none.atrp, none.solv, none.depth], [null, null, null, null]);
  });

  it("reads a summary saved before the named metrics with them empty", () => {
    const old = readSummary(JSON.stringify({ slotAt: "2026-12-14T12:00:00.000Z", grids: 1, done: 1, average: 5, top3Percent: 20 }))!;
    assert.deepEqual([old.arp, old.atrp, old.solv, old.depth], [null, null, null, null]);
    assert.equal(old.average, 5);
  });
});
