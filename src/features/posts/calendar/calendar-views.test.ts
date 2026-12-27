import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createDraft, approve, type Post } from "../model";
import type { ScheduleView } from "../schedule-rules";
import { calendarHref, dropPlan, hourOf, isCalendarView, nudgeTarget, readView, shiftDay, timeAtHour, weekOf } from "./calendar-views";

function post(day: string, approved = false): Post {
  const made = createDraft({ id: "bread-01", tipo: "novidade", titulo: "Sourdough", texto: "Fresh at 7.", dia: day, cta: { tipo: "nenhum" } });
  assert.ok(made.ok);
  return approved ? approve(made.value, "2027-03-01T12:00:00.000Z") : made.value;
}

function schedule(day: string, time: string, state: ScheduleView["state"] = "scheduled"): ScheduleView {
  return { state, publishAt: "", nextAttemptAt: "", localDay: day, localTime: time, timeZone: "America/Sao_Paulo", attempts: 0, errorCode: null, errorText: null, googleName: null, publishedAt: null };
}

describe("calendar views", () => {
  it("reads only month, week, day and list", () => {
    assert.equal(readView("week"), "week");
    assert.equal(readView("day"), "day");
    assert.equal(readView("list"), "list");
    assert.equal(readView("year"), "month");
    assert.equal(readView(undefined), "month");
    assert.ok(isCalendarView("month"));
  });

  it("lays a week out from Sunday to Saturday, across a month end", () => {
    assert.deepEqual(weekOf("2027-03-03"), ["2027-02-28", "2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05", "2027-03-06"]);
    assert.equal(weekOf("2027-02-28")[0], "2027-02-28");
  });

  it("moves a day forward and back across months and years", () => {
    assert.equal(shiftDay("2027-12-31", 1), "2028-01-01");
    assert.equal(shiftDay("2027-03-01", -1), "2027-02-28");
    assert.equal(shiftDay("2027-03-01", 7), "2027-03-08");
  });

  it("builds links that keep the view and the day", () => {
    assert.equal(calendarHref("week", "2027-03-03"), "/app/posts?mes=2027-03&view=week&day=2027-03-03");
    assert.equal(calendarHref("day", "2027-03-03"), "/app/posts?mes=2027-03&view=day&day=2027-03-03");
    assert.equal(calendarHref("month", "2027-03-03"), "/app/posts?mes=2027-03");
  });

  it("reads the hour of a schedule and keeps the minutes when the hour changes", () => {
    assert.equal(hourOf("09:30"), 9);
    assert.equal(hourOf("bad"), null);
    assert.equal(timeAtHour("09:30", 14), "14:30");
  });
});

describe("dropping a post", () => {
  it("moves a draft to another day and ignores the hour", () => {
    assert.deepEqual(dropPlan(post("2027-03-10"), null, { day: "2027-03-12", hour: 15 }), { kind: "move", day: "2027-03-12" });
    assert.equal(dropPlan(post("2027-03-10"), null, { day: "2027-03-10", hour: 15 }), null);
  });

  it("reschedules a scheduled post to the day and hour it lands on, keeping its minutes", () => {
    const approved = post("2027-03-10", true);
    assert.deepEqual(dropPlan(approved, schedule("2027-03-10", "09:30"), { day: "2027-03-12", hour: 15 }), { kind: "reschedule", day: "2027-03-12", time: "15:30" });
    assert.deepEqual(dropPlan(approved, schedule("2027-03-10", "09:30"), { day: "2027-03-12", hour: null }), { kind: "reschedule", day: "2027-03-12", time: "09:30" });
    assert.equal(dropPlan(approved, schedule("2027-03-10", "09:30"), { day: "2027-03-10", hour: 9 }), null);
  });

  it("leaves approved posts without a schedule and posts being published or already out where they are", () => {
    const approved = post("2027-03-10", true);
    assert.equal(dropPlan(approved, null, { day: "2027-03-12", hour: 10 }), null);
    for (const state of ["publishing", "published", "failed"] as const) {
      assert.equal(dropPlan(approved, schedule("2027-03-10", "09:30", state), { day: "2027-03-12", hour: 10 }), null);
    }
  });
});

describe("moving a post with the keyboard", () => {
  it("moves a day with Alt and the left or right arrow", () => {
    assert.deepEqual(nudgeTarget(post("2027-03-10"), null, "ArrowRight"), { day: "2027-03-11", hour: null });
    assert.deepEqual(nudgeTarget(post("2027-03-10"), null, "ArrowLeft"), { day: "2027-03-09", hour: null });
  });

  it("moves a scheduled post an hour with the up or down arrow, within the day", () => {
    const approved = post("2027-03-10", true);
    assert.deepEqual(nudgeTarget(approved, schedule("2027-03-10", "09:30"), "ArrowDown"), { day: "2027-03-10", hour: 10 });
    assert.deepEqual(nudgeTarget(approved, schedule("2027-03-10", "09:30"), "ArrowUp"), { day: "2027-03-10", hour: 8 });
    assert.equal(nudgeTarget(approved, schedule("2027-03-10", "23:30"), "ArrowDown"), null);
    assert.equal(nudgeTarget(post("2027-03-10"), null, "ArrowDown"), null);
    assert.equal(nudgeTarget(post("2027-03-10"), null, "Enter"), null);
  });
});
