import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { goalsFor, nextStep, NO_ANSWERS, quizFlow, readStep, setupRedirect, typesFor, type Answers, type Progress } from "./quiz";

const answers = (change: Partial<Answers> = {}): Answers => ({ ...NO_ANSWERS, ...change });
const progress = (change: Partial<Progress> = {}): Progress => ({ step: "who", completed: false, ownsBusiness: false, hasBusiness: false, ...change });

describe("the questions", () => {
  it("follow who answers", () => {
    assert.deepEqual(quizFlow(answers({ audience: "own" }), false), ["who", "type", "offer", "goal", "company"]);
    assert.deepEqual(quizFlow(answers({ audience: "agency" }), false), ["who", "goal", "type", "offer", "company"]);
    assert.deepEqual(quizFlow(answers({ audience: "agency", goal: "lead" }), false), ["who", "goal", "type", "city"]);
  });

  it("leave the business out when the account already has one", () => {
    assert.ok(!quizFlow(answers({ audience: "own" }), true).includes("company"));
  });

  it("offer shop types and shop goals only to online stores", () => {
    assert.ok(typesFor(answers({ audience: "shop" })).includes("fashion"));
    assert.ok(!typesFor(answers({ audience: "own" })).includes("fashion"));
    assert.deepEqual(goalsFor(answers({ audience: "shop" })), ["nearby", "rivals", "site"]);
    assert.ok(!goalsFor(answers({ audience: "own" })).includes("lead"));
  });
});

describe("an answer", () => {
  it("drops the later answers that no longer fit", () => {
    const before = answers({ audience: "own", businessType: "food", goal: "rank", keywords: ["pizza"] });
    const read = readStep("who", before, { audience: "shop" });
    assert.ok(read.ok);
    assert.deepEqual([read.answers.businessType, read.answers.goal, read.answers.keywords], [null, null, []]);
  });

  it("keeps the keywords while the type is the same", () => {
    const before = answers({ audience: "own", businessType: "food", keywords: ["pizza"] });
    const same = readStep("type", before, { businessType: "food" });
    const other = readStep("type", before, { businessType: "dent" });
    assert.ok(same.ok && other.ok);
    assert.deepEqual([same.answers.keywords, other.answers.keywords], [["pizza"], []]);
  });

  it("is refused when it is missing, unknown or from another audience", () => {
    assert.deepEqual(readStep("who", NO_ANSWERS, null), { ok: false, error: "choose" });
    assert.deepEqual(readStep("who", NO_ANSWERS, { audience: "robot" }), { ok: false, error: "choose" });
    assert.deepEqual(readStep("type", answers({ audience: "own" }), { businessType: "fashion" }), { ok: false, error: "choose" });
    assert.deepEqual(readStep("goal", answers({ audience: "shop" }), { goal: "rank" }), { ok: false, error: "choose" });
  });

  it("takes one to three keywords and joins repeated ones", () => {
    const read = readStep("offer", NO_ANSWERS, { keywords: ["Pizza", " pizza ", "sushi"] });
    assert.ok(read.ok);
    assert.equal(read.answers.keywords.length, 2);
    assert.deepEqual(readStep("offer", NO_ANSWERS, { keywords: [] }), { ok: false, error: "keywords" });
    assert.deepEqual(readStep("offer", NO_ANSWERS, { keywords: ["a1", "b2", "c3", "d4"] }), { ok: false, error: "tooMany" });
  });

  it("names the business by name and city, or by its Google Maps link", () => {
    const typed = readStep("company", NO_ANSWERS, { businessName: " Bella   Pizza ", city: "Austin", site: "bella.com" });
    assert.ok(typed.ok);
    assert.equal(typed.answers.businessName, "Bella Pizza");
    assert.ok(readStep("company", NO_ANSWERS, { mapsLink: "https://maps.app.goo.gl/abc123" }).ok);
    assert.deepEqual(readStep("company", NO_ANSWERS, { businessName: "B", city: "Austin" }), { ok: false, error: "name" });
    assert.deepEqual(readStep("company", NO_ANSWERS, { businessName: "Bella", city: "" }), { ok: false, error: "city" });
    assert.deepEqual(readStep("company", NO_ANSWERS, { mapsLink: "https://example.com" }), { ok: false, error: "link" });
    assert.deepEqual(readStep("company", NO_ANSWERS, { businessName: "Bella", city: "Austin", site: "not a site" }), { ok: false, error: "site" });
  });
});

describe("the way through the quiz", () => {
  it("goes question by question the first time", () => {
    assert.equal(nextStep("who", answers({ audience: "own" }), progress()), "type");
    assert.equal(nextStep("company", answers({ audience: "own" }), progress()), "plan");
  });

  it("goes back to the plan after a change, through the questions the change opened", () => {
    const done = progress({ completed: true, ownsBusiness: true, hasBusiness: true });
    const full = answers({ audience: "own", businessType: "food", keywords: ["pizza"], goal: "rank" });
    assert.equal(nextStep("goal", full, done), "plan");
    assert.equal(nextStep("type", { ...full, keywords: [] }, done), "offer");
  });

  it("resumes where the person stopped", () => {
    const own = answers({ audience: "own" });
    assert.equal(setupRedirect("business", own, progress({ step: "goal" }), true), "/setup/goal");
    assert.equal(setupRedirect("goal", own, progress({ step: "goal" }), true), null);
    assert.equal(setupRedirect("plan", own, progress({ step: "offer" }), true), "/setup/offer");
    assert.equal(setupRedirect("city", own, progress({ step: "offer" }), true), "/setup/offer");
  });

  it("does not send an account that already works back to the questions", () => {
    assert.equal(setupRedirect("business", NO_ANSWERS, progress({ hasBusiness: true }), false), "/app");
    assert.equal(setupRedirect("business", NO_ANSWERS, progress({ completed: true }), true), "/app");
  });
});
