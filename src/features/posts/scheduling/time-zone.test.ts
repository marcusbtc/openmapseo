import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { afterFailure, backoffMs, checkWhen, MAX_ATTEMPTS, statusOf, type ScheduleView } from "../schedule-rules";
import { createDraft, approve, type Post } from "../model";
import { addDays, isClockTime, isTimeZone, localParts, todayIn, weekdayOf, zonedInstant } from "./time-zone";

describe("time zones", () => {
  it("turns a local day and time into the UTC instant of that zone", () => {
    assert.equal(zonedInstant("2027-03-10", "09:00", "America/Sao_Paulo")?.toISOString(), "2027-03-10T12:00:00.000Z");
    assert.equal(zonedInstant("2027-07-01", "09:00", "America/New_York")?.toISOString(), "2027-07-01T13:00:00.000Z");
    assert.equal(zonedInstant("2027-01-15", "09:00", "America/New_York")?.toISOString(), "2027-01-15T14:00:00.000Z");
    assert.equal(zonedInstant("2027-07-01", "23:30", "Asia/Tokyo")?.toISOString(), "2027-07-01T14:30:00.000Z");
    assert.equal(zonedInstant("2027-07-01", "08:15", "UTC")?.toISOString(), "2027-07-01T08:15:00.000Z");
  });

  it("moves a time that does not exist on a clock change forward instead of failing", () => {
    const skipped = zonedInstant("2027-03-14", "02:30", "America/New_York");
    assert.ok(skipped);
    assert.equal(localParts(skipped, "America/New_York").day, "2027-03-14");
  });

  it("refuses bad days, times and zones", () => {
    assert.equal(zonedInstant("2027-02-30", "09:00", "UTC"), null);
    assert.equal(zonedInstant("2027-02-10", "24:00", "UTC"), null);
    assert.equal(zonedInstant("2027-02-10", "09:00", "Mars/Olympus"), null);
    assert.equal(isTimeZone("Europe/Lisbon"), true);
    assert.equal(isTimeZone(""), false);
    assert.equal(isClockTime("7:00"), false);
    assert.equal(isClockTime("07:00"), true);
  });

  it("reads the local day and time of an instant and today in a zone", () => {
    assert.deepEqual(localParts(new Date("2027-01-01T02:30:00Z"), "America/Sao_Paulo"), { day: "2026-12-31", time: "23:30" });
    assert.equal(todayIn("Asia/Tokyo", new Date("2027-01-01T16:00:00Z")), "2027-01-02");
    assert.equal(todayIn("not/a-zone", new Date("2027-01-01T16:00:00Z")), "2027-01-01");
    assert.equal(addDays("2027-12-31", 1), "2028-01-01");
    assert.equal(weekdayOf("2027-01-03"), 0);
  });
});

function post(phase: "rascunho" | "aprovado"): Post {
  const draft = createDraft({ id: "p-one", tipo: "novidade", titulo: "Title", texto: "Text", dia: "2027-01-05", cta: { tipo: "nenhum" } });
  if (!draft.ok) throw new Error(draft.error);
  return phase === "aprovado" ? approve(draft.value, "2027-01-01T00:00:00.000Z") : draft.value;
}

function schedule(state: ScheduleView["state"]): ScheduleView {
  return { state, publishAt: "", nextAttemptAt: "", localDay: "2027-01-05", localTime: "09:00", timeZone: "UTC", attempts: 0, errorCode: null, errorText: null, googleName: null, publishedAt: null };
}

describe("schedule rules", () => {
  it("names the status of a post from its phase, its schedule and its publication", () => {
    assert.equal(statusOf(post("rascunho"), null, null), "draft");
    assert.equal(statusOf(post("rascunho"), schedule("scheduled"), null), "draft");
    assert.equal(statusOf(post("aprovado"), null, null), "approved");
    assert.equal(statusOf(post("aprovado"), schedule("scheduled"), null), "scheduled");
    assert.equal(statusOf(post("aprovado"), schedule("publishing"), null), "scheduled");
    assert.equal(statusOf(post("aprovado"), schedule("published"), null), "published");
    assert.equal(statusOf(post("aprovado"), schedule("failed"), null), "failed");
    assert.equal(statusOf(post("aprovado"), null, { at: "x", googleName: "y" }), "published");
  });

  it("retries Google outages and limits with a growing wait, up to the last attempt", () => {
    const now = new Date("2027-01-05T12:00:00Z");
    assert.equal(backoffMs(1), 5 * 60 * 1000);
    assert.equal(backoffMs(2), 15 * 60 * 1000);
    assert.deepEqual(afterFailure(1, "indisponivel", now), { state: "scheduled", nextAttemptAt: new Date("2027-01-05T12:05:00Z") });
    assert.deepEqual(afterFailure(2, "limite", now), { state: "scheduled", nextAttemptAt: new Date("2027-01-05T12:15:00Z") });
    assert.deepEqual(afterFailure(MAX_ATTEMPTS, "indisponivel", now), { state: "failed" });
    assert.deepEqual(afterFailure(1, "recusado", now), { state: "failed" });
    assert.deepEqual(afterFailure(1, "token", now), { state: "failed" });
  });

  it("refuses a time in the past or more than a year ahead", () => {
    const now = new Date("2027-01-05T12:00:00Z");
    assert.equal(checkWhen(new Date("2027-01-05T12:00:30Z"), now), "passado");
    assert.equal(checkWhen(new Date("2027-01-05T13:00:00Z"), now), null);
    assert.equal(checkWhen(new Date("2028-02-05T13:00:00Z"), now), "longe");
  });
});
