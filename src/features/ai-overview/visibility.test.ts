import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MotorIa, VerifiedRow } from "./read";
import { answersOf, engineScores, focusOf, leadingSources, leadingVoices, questionsOf, visibilityOf } from "./visibility";

type Options = { cited?: boolean; silent?: boolean; before?: boolean; position?: number; mentions?: string[]; sources?: string[]; fromSite?: boolean; text?: string; day?: number };

function row(search: string, engine: MotorIa, { cited = false, silent = false, before, position, mentions = [], sources = [], fromSite = false, text = "An answer", day = 1 }: Options = {}): VerifiedRow {
  return {
    search,
    engine,
    ok: true,
    checkedAt: new Date(Date.UTC(2026, 11, day)),
    citedBefore: before,
    reading: { hasAnswer: !silent, text: silent ? "" : text, sources: sources.map((domain) => ({ domain, url: null, title: null })), others: mentions, cited, siteIsSource: fromSite, mentions, position: position ?? null, sentiment: null, sentence: null },
  };
}

describe("AI visibility: the numbers of the card", () => {
  it("counts answers, not checks, and leaves failed rows out", () => {
    const answers = answersOf([
      row("bakery", "google", { silent: true }),
      row("bakery", "chatgpt", { cited: true, position: 1, fromSite: true, day: 3 }),
      row("bakery", "gemini", { cited: true, position: 2 }),
      { search: "bread", engine: "claude", ok: false, checkedAt: new Date(), reading: null },
    ]);
    assert.deepEqual(visibilityOf(answers), { named: 2, answered: 2, silent: 1, first: 1, fromSite: 1, gained: null, lastAt: new Date(Date.UTC(2026, 11, 3)) });
  });

  it("the change only compares answers that have a previous one", () => {
    const answers = answersOf([row("a", "google", { cited: true, before: false }), row("a", "chatgpt", { before: true }), row("a", "gemini", { cited: true, before: false }), row("b", "google", { cited: true })]);
    assert.equal(visibilityOf(answers).gained, 1);
  });

  it("groups by question whatever the capitals, best question first, AIs in a fixed order", () => {
    const answers = answersOf([row("Bread", "gemini"), row("bakery", "chatgpt"), row("Bakery", "google", { cited: true }), row("cake", "google", { silent: true })]);
    assert.deepEqual(questionsOf(answers).map((q) => [q.search, q.named, q.answered, q.answers.map((a) => a.engine)]), [
      ["bakery", 1, 2, ["google", "chatgpt"]],
      ["Bread", 0, 1, ["gemini"]],
      ["cake", 0, 0, ["google"]],
    ]);
    assert.deepEqual(engineScores(answers), [
      { engine: "google", named: 1, answered: 1 },
      { engine: "chatgpt", named: 0, answered: 1 },
      { engine: "gemini", named: 0, answered: 1 },
    ]);
  });

  it("cuts a very long answer", () => {
    const [answer] = answersOf([row("a", "google", { text: "x".repeat(6_000) })]);
    assert.equal(answer!.reading.text.length, 2_501);
  });
});

describe("AI visibility: the lists", () => {
  const rivals = ["Alder Bread", "Birch Ovens", "Cedar Loaves", "Dogwood Flour", "Elm Pastry", "Fir Kitchen"];

  it("your business is always on the list, even when nobody names it", () => {
    const voices = leadingVoices(answersOf([row("a", "google", { mentions: rivals }), row("a", "gemini", { mentions: rivals.slice(0, 2) })]), "Maple Crumbs");
    assert.equal(voices.length, 5);
    assert.deepEqual(voices.at(-1), { name: "Maple Crumbs", answers: 0, percent: 0, you: true });
  });

  it("without any name read there is no list", () => {
    assert.deepEqual(leadingVoices(answersOf([row("a", "google")]), "Maple Crumbs"), []);
  });

  it("sources are counted by answer and mark your website", () => {
    const answers = answersOf([row("a", "google", { sources: ["guide.example", "maple.example"] }), row("a", "gemini", { sources: ["guide.example"] })]);
    assert.deepEqual(leadingSources(answers, "https://www.maple.example/"), [
      { domain: "guide.example", answers: 2, yours: false },
      { domain: "maple.example", answers: 1, yours: true },
    ]);
  });
});

describe("AI visibility: where to start", () => {
  it("puts the question you left first, then one nobody names you for, then a tip", () => {
    const answers = answersOf([
      row("bakery", "google", { cited: true, before: true }),
      row("bakery", "chatgpt", { before: true, mentions: ["Alder Bread", "Birch Ovens", "Cedar Loaves"] }),
      row("cake", "google", { mentions: ["Birch Ovens"] }),
    ]);
    assert.deepEqual(focusOf(answers, "Maple Crumbs"), [
      { kind: "lost", search: "bakery", engines: ["chatgpt"], rivals: ["Alder Bread", "Birch Ovens"] },
      { kind: "absent", search: "cake", rivals: ["Birch Ovens"] },
      { kind: "tip", tip: "prices" },
    ]);
  });

  it("points at the website when answers name you and none used it", () => {
    assert.deepEqual(focusOf(answersOf([row("bakery", "google", { cited: true })]), "Maple Crumbs"), [{ kind: "site" }, { kind: "tip", tip: "prices" }, { kind: "tip", tip: "words" }]);
  });

  it("an AI that gave no answer is not a loss", () => {
    const focus = focusOf(answersOf([row("bakery", "google", { silent: true, before: true })]), "Maple Crumbs");
    assert.deepEqual(focus.map((item) => item.kind), ["tip", "tip", "tip"]);
  });
});
