import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { withoutOpenItems, type ProposalFindings, type ProposalOffer } from "@/features/proposals/model";

import { buildDeck, gridCells, readPresentSource, presentHref, reviewTarget } from "./model";

const findings: ProposalFindings = {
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

const offer: ProposalOffer = { planName: "Local Pro", price: "R$ 890", period: "por mês", includes: ["Posts", "Reviews"], notes: "", validUntil: "31/01" };

describe("present sources", () => {
  it("reads a pre-analysis, a profile or a proposal and nothing else", () => {
    assert.deepEqual(readPresentSource("pre:abc123"), { kind: "pre", id: "abc123" });
    assert.deepEqual(readPresentSource("profile:p1"), { kind: "profile", id: "p1" });
    assert.deepEqual(readPresentSource("proposal:x9"), { kind: "proposal", id: "x9" });
    assert.equal(readPresentSource("grid:1"), null);
    assert.equal(readPresentSource("pre:"), null);
    assert.equal(readPresentSource(`pre:${"a".repeat(65)}`), null);
    assert.equal(readPresentSource(undefined), null);
    assert.equal(presentHref({ kind: "proposal", id: "x 9" }), "/present?from=proposal%3Ax%209");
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
    assert.deepEqual(gridCells([1, 3, 4, 10, 11, 20, null]), ["top", "top", "mid", "mid", "low", "low", "out"]);
  });
});

describe("the deck", () => {
  it("has every slide in order when the data is there", () => {
    const deck = buildDeck({ findings, offer, grid: { keyword: "padaria campinas", size: 3, ranks: [1, 2, 3, 4, 5, null, 12, 1, 1] } });
    assert.deepEqual(
      deck.map((s) => s.kind),
      ["cover", "rivals", "health", "grid", "reviews", "actions", "offer"],
    );
  });

  it("leaves out the slides and issues that say what to fix when they are hidden", () => {
    const deck = buildDeck({ findings: withoutOpenItems(findings), offer, grid: null });
    assert.ok(!deck.some((s) => s.kind === "actions" || s.kind === "reviews"));
    const health = deck.find((s) => s.kind === "health");
    assert.deepEqual(health, { kind: "health", score: 64, issues: [], hidden: true });
  });

  it("puts the business first among its top 3 competitors", () => {
    const rivals = buildDeck({ findings, offer: null, grid: null }).find((s) => s.kind === "rivals");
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
    const health = buildDeck({ findings, offer: null, grid: null }).find((s) => s.kind === "health");
    assert.ok(health && health.kind === "health");
    assert.equal(health.score, 64);
    assert.deepEqual(health.issues.map((i) => i.item), ["descricao", "fotos", "horario", "site", "telefone"]);
  });

  it("counts the five-star reviews needed to match the leader", () => {
    const reviews = buildDeck({ findings, offer: null, grid: null }).find((s) => s.kind === "reviews");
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
    const stored = buildDeck({ findings, offer: null, grid: null }).find((s) => s.kind === "actions");
    assert.ok(stored && stored.kind === "actions");
    assert.deepEqual(stored.actions.map((a) => a.title), ["Write the description", "Reply to reviews"]);
    assert.deepEqual(stored.steps, []);
    const planned = buildDeck({ findings: { ...findings, actions: [] }, offer: null, grid: null }).find((s) => s.kind === "actions");
    assert.ok(planned && planned.kind === "actions");
    assert.deepEqual(planned.actions, []);
    assert.equal(planned.steps[0]!.key, "fix.descricao");
  });

  it("leaves out slides it has no data for, and the offer when the proposal has none", () => {
    const bare: ProposalFindings = { ...findings, health: null, grids: [], reviews: null, competitors: [], actions: [] };
    const deck = buildDeck({ findings: bare, offer: { planName: "", price: "", period: "", includes: [], notes: "", validUntil: "" }, grid: null });
    assert.deepEqual(
      deck.map((s) => s.kind),
      ["cover", "actions"],
    );
  });

  it("shows the grid slide from the stored grid summary when there is no snapshot", () => {
    const grid = buildDeck({ findings, offer: null, grid: null }).find((s) => s.kind === "grid");
    assert.ok(grid && grid.kind === "grid");
    assert.equal(grid.snapshot, null);
    assert.deepEqual(grid.grids, findings.grids);
  });
});
