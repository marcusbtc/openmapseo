import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { pulseOf, standingAmong, stepsOf, type PostMark } from "./pulse";

const TODAY = "2026-12-24";
const ago = (days: number, extra: Partial<PostMark> = {}): PostMark => ({
  day: new Date(Date.parse(`${TODAY}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10),
  image: true,
  button: true,
  ...extra,
});

describe("pulse of the posts of a business", () => {
  it("counts the days since the last post, in any order", () => {
    const pulse = pulseOf([ago(40), ago(12), ago(19)], TODAY);
    assert.equal(pulse.sinceLast, 12);
    assert.equal(pulse.last, "2026-12-12");
    assert.equal(pulse.averageGap, 14);
    assert.equal(pulse.recent, 2);
  });

  it("ends the last week today, so a post of 6 days ago is in it and one of 7 days ago is not", () => {
    const { weeks } = pulseOf([ago(0), ago(6), ago(7)], TODAY);
    assert.equal(weeks.length, 26);
    assert.equal(weeks.at(-1)?.to, TODAY);
    assert.equal(weeks.at(-1)?.marks.length, 2);
    assert.equal(weeks.at(-2)?.marks.length, 1);
  });

  it("sets the pace by the age of the last post", () => {
    assert.equal(pulseOf([], TODAY).pace, "none");
    assert.equal(pulseOf([ago(7)], TODAY).pace, "onPace");
    assert.equal(pulseOf([ago(8)], TODAY).pace, "late");
    assert.equal(pulseOf([ago(31)], TODAY).pace, "quiet");
  });

  it("finds the longest run of weeks without a post, from three weeks on", () => {
    const posted = Array.from({ length: 26 }, (_, week) => week).filter((week) => week < 5 || week > 9);
    assert.deepEqual(pulseOf(posted.map((week) => ago(week * 7)), TODAY).silence, { start: 16, length: 5 });
    const shortBreak = Array.from({ length: 26 }, (_, week) => week).filter((week) => week !== 3 && week !== 4);
    assert.equal(pulseOf(shortBreak.map((week) => ago(week * 7)), TODAY).silence, null);
  });

  it("does not call the weeks before the first post a silence", () => {
    assert.equal(pulseOf([ago(3), ago(10)], TODAY).silence, null);
    assert.deepEqual(pulseOf([ago(35)], TODAY).silence, { start: 21, length: 5 });
  });

  it("does not call a week empty when the reading stopped before it", () => {
    const pulse = pulseOf([ago(3), ago(20)], TODAY, { capped: true });
    assert.equal(pulse.weeks.length, 3);
    assert.equal(pulse.silence, null);
  });

  it("a post dated after today counts as today", () => {
    assert.equal(pulseOf([ago(-1)], TODAY).sinceLast, 0);
  });
});

describe("next steps", () => {
  const good = pulseOf([ago(2), ago(9)], TODAY);
  const calm = { rejected: 0, nextScheduled: new Date(), linked: true };

  it("has nothing to say about a business that is on pace and scheduled", () => {
    assert.deepEqual(stepsOf(good, calm), []);
  });

  it("shows at most three, a refused post first", () => {
    const poor = pulseOf([ago(40, { image: false, button: false })], TODAY);
    assert.deepEqual(stepsOf(poor, { rejected: 1, nextScheduled: null, linked: false }), ["rejected", "late", "photos"]);
  });

  it("asks for the first post when there is none, without counting photos", () => {
    assert.deepEqual(stepsOf(pulseOf([], TODAY), { ...calm, nextScheduled: null }), ["first"]);
  });

  it("does not ask for a post when one is already scheduled", () => {
    assert.deepEqual(stepsOf(pulseOf([ago(20)], TODAY), calm), []);
  });
});

describe("place among competitors", () => {
  const rival = (recent: number) => ({ name: "x", recent, last: null });
  it("compares the posts of the last 30 days", () => {
    assert.equal(standingAmong(3, []), null);
    assert.equal(standingAmong(3, [rival(1), rival(2), rival(6)]), "ahead");
    assert.equal(standingAmong(1, [rival(4), rival(2)]), "behind");
    assert.equal(standingAmong(2, [rival(4), rival(1)]), "level");
  });
});
