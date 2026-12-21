import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";

import { readAiScheduleInput, aiScheduleCost, scheduleRunKey, isScheduleRound, scheduleHistory } from "./schedule-model";

describe("AI visibility schedule input", () => {
  it("accepts weekly and monthly with searches, engines and a country, and cleans the searches", () => {
    const parsed = readAiScheduleInput({ searches: [" best  dentist ", "best dentist", "dentist near me"], engines: ["gemini", "google", "nope"], country: "US", frequency: "monthly", weekday: "tuesday", hour: 8, timeZone: "America/New_York" });
    assert.deepEqual(parsed, { searches: ["best dentist", "dentist near me"], engines: ["google", "gemini"], country: "US", schedule: { frequency: "monthly", weekday: 2, hour: 8, timeZone: "America/New_York" } });
  });

  it("names the first field that is wrong", () => {
    const base = { searches: ["a b"], engines: ["google"], country: "US", frequency: "weekly", weekday: 1, hour: 9 };
    assert.equal(readAiScheduleInput({ ...base, searches: [] }), "searches");
    assert.equal(readAiScheduleInput({ ...base, engines: [] }), "engines");
    assert.equal(readAiScheduleInput({ ...base, country: "ZZ" }), "country");
    assert.equal(readAiScheduleInput({ ...base, frequency: "biweekly" }), "frequency");
    assert.equal(readAiScheduleInput({ ...base, hour: 24 }), "hour");
    assert.equal(readAiScheduleInput({ ...base, timeZone: "Mars/Base" }), "time_zone");
  });
});

describe("AI visibility schedule price", () => {
  it("charges the on-demand check price per search and engine on every run, and estimates the month", () => {
    const saved = { billing: process.env.BILLING, percent: process.env.CREDIT_DISCOUNT_PERCENT };
    delete process.env.BILLING;
    delete process.env.CREDIT_DISCOUNT_PERCENT;
    try {
      const unit = CURRENT_PRICE.visaoIaBusca;
      assert.deepEqual(aiScheduleCost(3, ["google", "chatgpt"], "weekly"), { perRun: 6 * unit, perMonth: Math.ceil(6 * unit * (52 / 12)) });
      assert.deepEqual(aiScheduleCost(3, ["google", "chatgpt"], "monthly"), { perRun: 6 * unit, perMonth: 6 * unit });
      assert.deepEqual(aiScheduleCost(1, ["google", "perplexity"], "monthly"), { perRun: unit + CURRENT_PRICE.aiAnswerPerplexity, perMonth: unit + CURRENT_PRICE.aiAnswerPerplexity });
      assert.deepEqual(aiScheduleCost(1, ["google"], "monthly", 18), { perRun: unit + 18, perMonth: unit + 18 });
    } finally {
      if (saved.billing !== undefined) process.env.BILLING = saved.billing;
      if (saved.percent !== undefined) process.env.CREDIT_DISCOUNT_PERCENT = saved.percent;
    }
  });
});

describe("AI visibility schedule runs", () => {
  it("gives each slot its own key, so a slot is charged once", () => {
    const at = new Date("2026-12-21T12:00:00Z");
    const key = scheduleRunKey("cmabc123456789xyz", at);
    assert.match(key, /^[A-Za-z0-9_-]{8,64}$/);
    assert.equal(scheduleRunKey("cmabc123456789xyz", at), key);
    assert.notEqual(scheduleRunKey("cmabc123456789xyz", new Date(at.getTime() + 1000)), key);
    assert.ok(isScheduleRound(`p1:${key}`));
    assert.ok(!isScheduleRound("p1:v0a1b2c3d4"));
  });

  it("builds the history newest first with the share named and the change from the run before", () => {
    const rows = [
      { round: "p1:sched-a", doneAt: new Date("2026-12-01T12:00:00Z"), status: "ok", cited: false },
      { round: "p1:sched-a", doneAt: new Date("2026-12-01T12:00:00Z"), status: "ok", cited: true },
      { round: "p1:sched-b", doneAt: new Date("2026-12-08T12:00:00Z"), status: "ok", cited: true },
      { round: "p1:sched-b", doneAt: new Date("2026-12-08T12:00:00Z"), status: "ok", cited: true },
      { round: "p1:sched-b", doneAt: new Date("2026-12-08T12:00:00Z"), status: "falhou", cited: false },
      { round: "p1:vmanual", doneAt: new Date("2026-12-09T12:00:00Z"), status: "ok", cited: false },
    ];
    assert.deepEqual(scheduleHistory(rows), [
      { round: "p1:sched-b", at: new Date("2026-12-08T12:00:00Z"), checked: 2, cited: 2, failed: 1, percent: 100, change: 50 },
      { round: "p1:sched-a", at: new Date("2026-12-01T12:00:00Z"), checked: 2, cited: 1, failed: 0, percent: 50, change: null },
    ]);
  });
});
