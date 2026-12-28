import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement, Fragment } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { withoutOpenItems, type Findings } from "./findings";
import { presentHref } from "./link";
import { presentTranslator } from "./copy";
import { buildDeck, gridCells, readPresentSource, reviewTarget } from "./model";
import { slideNodes } from "./slides";

const findings: Findings = {
  business: { name: "Padaria do Largo", city: "Campinas", category: "Padaria" },
  source: "profile",
  readAt: "2026-12-10T10:00:00.000Z",
  health: {
    score: 64,
    gaps: [
      { item: "descricao", state: "falta", pointsLost: 12 },
      { item: "fotos", state: "parcial", pointsLost: 6 },
      { item: "horario", state: "parcial", pointsLost: 4 },
      { item: "site", state: "falta", pointsLost: 3 },
      { item: "telefone", state: "falta", pointsLost: 2 },
      { item: "servicos", state: "parcial", pointsLost: 1 },
    ],
  },
  grids: [{ keyword: "padaria campinas", arp: 6.4, solv: 22 }],
  reviews: { rating: 4.3, count: 128, answeredPct: 41 },
  competitors: [
    { name: "Pão Bom", rating: 4.7, reviewCount: 640 },
    { name: "Forno Real", rating: 4.5, reviewCount: 90 },
    { name: "Sem Nota", rating: null, reviewCount: null },
  ],
  actions: [
    { title: "Write the description", detail: "It is empty." },
    { title: "Reply to reviews", detail: "41% answered." },
  ],
};

describe("present sources", () => {
  it("reads a pre-analysis or a profile and nothing else", () => {
    assert.deepEqual(readPresentSource("pre:abc123"), { kind: "pre", id: "abc123" });
    assert.deepEqual(readPresentSource("profile:p1"), { kind: "profile", id: "p1" });
    assert.equal(readPresentSource("proposal:x9"), null);
    assert.equal(readPresentSource("grid:1"), null);
    assert.equal(readPresentSource("pre:"), null);
    assert.equal(readPresentSource(`pre:${"a".repeat(65)}`), null);
    assert.equal(readPresentSource(undefined), null);
    assert.equal(presentHref({ kind: "profile", id: "x 9" }), "/present?from=profile%3Ax%209");
  });
});

describe("review goal on the slide", () => {
  it("aims at the best competitor rating above yours, or 4.8 when nobody is ahead", () => {
    assert.equal(reviewTarget(4.3, [4.7, 4.5, null]), 4.7);
    assert.equal(reviewTarget(4.3, [4.1]), 4.8);
    assert.equal(reviewTarget(4.9, [4.7]), null);
    assert.equal(reviewTarget(4.3, [5]), 4.8);
    assert.equal(reviewTarget(null, [4.7]), 4.7);
  });
});

describe("grid snapshot", () => {
  it("turns ranks into colour bands", () => {
    assert.deepEqual(gridCells([1, 3, 4, 10, 11, 20, null]).map((cell) => cell.band), ["top", "top", "mid", "mid", "low", "low", "out"]);
  });
});

describe("the deck", () => {
  it("writes the rank in every square of the map, so the color never speaks alone", () => {
    const deck = buildDeck({ findings, grid: { keyword: "padaria campinas", size: 2, ranks: [1, 7, 14, null] } });
    const html = renderToStaticMarkup(createElement(Fragment, null, slideNodes(deck, { t: presentTranslator("en"), language: "en", brandName: "Agency", date: "December 8, 2026" })));
    assert.deepEqual([...html.matchAll(/<span data-band="\w+">([^<]+)<\/span>/g)].map(([, rank]) => rank), ["1", "7", "14", "20+"]);
  });

  it("has every slide in order when the data is there", () => {
    const deck = buildDeck({ findings, grid: { keyword: "padaria campinas", size: 3, ranks: [1, 2, 3, 4, 5, null, 12, 1, 1] } });
    assert.deepEqual(
      deck.map((s) => s.kind),
      ["cover", "rivals", "health", "grid", "reviews", "actions"],
    );
  });

  it("leaves out the slides and issues that say what to fix when they are hidden", () => {
    const deck = buildDeck({ findings: withoutOpenItems(findings), grid: null });
    assert.ok(!deck.some((s) => s.kind === "actions" || s.kind === "reviews"));
    const health = deck.find((s) => s.kind === "health");
    assert.deepEqual(health, { kind: "health", score: 64, issues: [], hidden: true });
  });

  it("puts the business first among its top 3 competitors", () => {
    const rivals = buildDeck({ findings, grid: null }).find((s) => s.kind === "rivals");
    assert.ok(rivals && rivals.kind === "rivals");
    assert.deepEqual(
      rivals.rows.map((r) => [r.name, r.you, r.rating, r.reviewCount]),
      [
        ["Padaria do Largo", true, 4.3, 128],
        ["Pão Bom", false, 4.7, 640],
        ["Forno Real", false, 4.5, 90],
        ["Sem Nota", false, null, null],
      ],
    );
  });

  it("shows the five issues that cost the most points", () => {
    const health = buildDeck({ findings, grid: null }).find((s) => s.kind === "health");
    assert.ok(health && health.kind === "health");
    assert.equal(health.score, 64);
    assert.deepEqual(health.issues.map((i) => i.item), ["descricao", "fotos", "horario", "site", "telefone"]);
  });

  it("counts the five-star reviews needed to match the leader", () => {
    const reviews = buildDeck({ findings, grid: null }).find((s) => s.kind === "reviews");
    assert.ok(reviews && reviews.kind === "reviews");
    assert.equal(reviews.target, 4.7);
    assert.equal(reviews.needed, 171);
    assert.equal(reviews.answeredPct, 41);
    assert.deepEqual(
      reviews.rivals.map((r) => [r.name, r.toPassCount]),
      [
        ["Pão Bom", 513],
        ["Forno Real", 0],
      ],
    );
  });

  it("uses the stored actions, or the plan steps when there are none", () => {
    const stored = buildDeck({ findings, grid: null }).find((s) => s.kind === "actions");
    assert.ok(stored && stored.kind === "actions");
    assert.deepEqual(stored.actions.map((a) => a.title), ["Write the description", "Reply to reviews"]);
    assert.deepEqual(stored.steps, []);
    const planned = buildDeck({ findings: { ...findings, actions: [] }, grid: null }).find((s) => s.kind === "actions");
    assert.ok(planned && planned.kind === "actions");
    assert.deepEqual(planned.actions, []);
    assert.equal(planned.steps[0]!.key, "fix.descricao");
  });

  it("leaves out slides it has no data for", () => {
    const bare: Findings = { ...findings, health: null, grids: [], reviews: null, competitors: [], actions: [] };
    const deck = buildDeck({ findings: bare, grid: null });
    assert.deepEqual(
      deck.map((s) => s.kind),
      ["cover", "actions"],
    );
  });

  it("shows the grid slide from the stored grid summary when there is no snapshot", () => {
    const grid = buildDeck({ findings, grid: null }).find((s) => s.kind === "grid");
    assert.ok(grid && grid.kind === "grid");
    assert.equal(grid.snapshot, null);
    assert.deepEqual(grid.grids, findings.grids);
  });
});
