import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Review, Stars } from "./machine";
import { filter } from "./machine";
import { filterOf, hrefOf, shownOf, sortOf, sortReviews, viewHref, viewOf } from "./profile-search";
import { MONTHS_SHOWN, reviewStatus, summarizeReviews, themeSides } from "./summary";

const NOW = new Date("2026-12-20T15:00:00Z");

const review = (id: string, stars: Stars, createdAt: string, more: Partial<Review> = {}): Review => ({ id, autor: `Guest ${id}`, estrelas: stars, texto: "", criadaEm: createdAt, respostaGoogle: null, sinal: "visto", fase: { tipo: "sem_rascunho" }, ...more });

const LIST = [
  review("a", 5, "2026-12-10T12:00:00Z", { respostaGoogle: "Thanks" }),
  review("b", 2, "2026-12-18T12:00:00Z", { sinal: "nova" }),
  review("c", 4, "2026-11-01T12:00:00Z", { fase: { tipo: "aguardando", texto: "Draft", creditos: 1, origem: "nossa" } }),
  review("d", 3, "2026-12-01T01:00:00Z", { sinal: "mudou", fase: { tipo: "aprovada", texto: "Ready", creditos: 1, origem: "nossa" } }),
  review("e", 5, "2024-01-05T12:00:00Z", { respostaGoogle: "Thanks" }),
];

describe("review summary", () => {
  it("counts ratings, replies and what waits for a person", () => {
    const summary = summarizeReviews(LIST, NOW);
    assert.equal(summary.total, 5);
    assert.equal(summary.average, 3.8);
    assert.deepEqual(summary.ratings.map(({ stars, count, percent }) => [stars, count, percent]), [[5, 2, 40], [4, 1, 20], [3, 1, 20], [2, 1, 20], [1, 0, 0]]);
    assert.deepEqual([summary.answered, summary.answeredPercent, summary.waiting, summary.waitingLow], [2, 40, 3, 2]);
    assert.deepEqual([summary.drafts, summary.approved, summary.created, summary.changed], [1, 1, 1, 1]);
    assert.deepEqual([summary.last30Days, summary.previous30Days], [3, 1]);
  });

  it("shows twelve months up to now and puts a review in the month of the app time zone", () => {
    const { months } = summarizeReviews(LIST, NOW);
    assert.equal(months.length, MONTHS_SHOWN);
    assert.equal(months[0]?.month, "2026-01");
    assert.deepEqual(months.slice(-2), [{ month: "2026-11", good: 1, low: 1 }, { month: "2026-12", good: 1, low: 1 }]);
  });

  it("has no average and no division by zero without reviews", () => {
    const summary = summarizeReviews([], NOW);
    assert.equal(summary.average, null);
    assert.equal(summary.answeredPercent, 0);
    assert.ok(summary.ratings.every(({ percent }) => percent === 0));
  });

  it("names the next thing each review needs", () => {
    assert.deepEqual(LIST.map(reviewStatus), ["answered", "waiting", "draft", "approved", "answered"]);
  });

  it("splits themes into praise and complaints, most mentioned first", () => {
    const theme = (name: "price" | "staff" | "quality" | "location", positive: number, negative: number) => ({ theme: name, mentions: positive + negative, positive, negative, positiveShare: 0, negativeShare: 0, reach: 0 });
    const sides = themeSides([theme("staff", 4, 1), theme("price", 2, 5), theme("quality", 9, 2), theme("location", 3, 3)]);
    assert.deepEqual(sides.praised.map((item) => item.theme), ["quality", "staff"]);
    assert.deepEqual(sides.criticized.map((item) => item.theme), ["price", "location"]);
  });
});

describe("review list address", () => {
  it("shows the newest first, wherever the review sits in the store", () => {
    assert.deepEqual(sortReviews(LIST, sortOf({})).map((item) => item.id), ["b", "a", "d", "c", "e"]);
    assert.deepEqual(sortReviews(LIST, sortOf({ o: "oldest" })).map((item) => item.id), ["e", "c", "d", "a", "b"]);
    assert.deepEqual(sortReviews(LIST, sortOf({ o: "lowest" })).map((item) => item.id), ["b", "d", "c", "a", "e"]);
  });

  it("each view opens the reviews it counts", () => {
    const idsOf = (href: string) => filter(LIST, filterOf(Object.fromEntries(new URLSearchParams(href.split("?")[1])))).map((item) => item.id);
    assert.deepEqual(idsOf(viewHref({}, "waiting")), ["b", "c", "d"]);
    assert.deepEqual(idsOf(viewHref({}, "answered")), ["a", "e"]);
    assert.deepEqual(idsOf(viewHref({}, "drafts")), ["c"]);
    assert.deepEqual(idsOf(viewHref({}, "approved")), ["d"]);
    assert.deepEqual(idsOf(viewHref({}, "changed")), ["b", "d"]);
    assert.deepEqual(idsOf(hrefOf({}, { s: "1", e: "low" })), ["b", "d"]);
  });

  it("a view keeps the rating and the order, and a new filter goes back to the first reviews", () => {
    assert.equal(viewHref({ e: "5", o: "oldest", s: "1", n: "40" }, "drafts"), "/app/reviews?e=5&f=aguardando&o=oldest");
    assert.equal(hrefOf({ s: "1", n: "40" }, {}), "/app/reviews?s=1&n=40");
    assert.equal(shownOf({ n: "40" }), 40);
    assert.equal(shownOf({ n: "-3" }), 20);
  });

  it("marks the open view, and none for a mix of filters", () => {
    assert.equal(viewOf(filterOf({})), "all");
    assert.equal(viewOf(filterOf({ s: "2" })), "answered");
    assert.equal(viewOf(filterOf({ f: "aprovada" })), "approved");
    assert.equal(viewOf(filterOf({ f: "publicada" })), null);
    assert.equal(viewOf(filterOf({ s: "1", m: "1" })), null);
  });
});
