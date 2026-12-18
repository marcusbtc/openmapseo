import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ACTION_SCREENS, hasReadings, readActions, readingsFingerprint, recommendationPrompt, screenHref, type ProfileReadings } from "./model";

const readings: ProfileReadings = {
  profile: { name: "Padaria do Largo", category: "Bakery", city: "Campinas" },
  health: { score: 72, readAt: "2026-12-10T10:00:00.000Z", gaps: [{ item: "descricao", state: "falta", pointsLost: 12 }, { item: "fotos", state: "parcial", pointsLost: 6 }], photos: 4 },
  grids: [{ keyword: "padaria campinas", arp: 6.4, atrp: 9.1, solv: 22, readAt: "2026-12-12T10:00:00.000Z" }],
  reviews: { rating: 4.3, count: 128, last30Days: 2, answeredPct: 41, latestAt: "2026-12-01T10:00:00.000Z" },
  posts: { last30Days: 0, lastAt: "2026-10-02T10:00:00.000Z" },
  insights: { views: 1800, previousViews: 2100, actions: 140, previousActions: 160, to: "2026-12-15" },
  competitors: { term: "padaria", yourRank: 5, top: [{ name: "Pão Bom", rank: 1, rating: 4.7, reviewCount: 640 }] },
};

const empty: ProfileReadings = { profile: { name: "X", category: null, city: null }, health: null, grids: [], reviews: null, posts: null, insights: null, competitors: null };

describe("recommendation readings", () => {
  it("knows when there is nothing to build on", () => {
    assert.equal(hasReadings(empty), false);
    assert.equal(hasReadings({ ...empty, reviews: readings.reviews }), true);
  });

  it("changes the fingerprint only when a reading changes, not when days pass", () => {
    const first = readingsFingerprint(readings);
    assert.equal(readingsFingerprint(structuredClone(readings)), first);
    assert.notEqual(readingsFingerprint({ ...readings, grids: [{ ...readings.grids[0], readAt: "2026-12-14T10:00:00.000Z" }] }), first);
    assert.notEqual(readingsFingerprint({ ...readings, reviews: { ...readings.reviews!, count: 129 } }), first);
    assert.equal(readingsFingerprint({ ...readings, reviews: { ...readings.reviews!, last30Days: 0 }, posts: { ...readings.posts!, last30Days: 3 } }), first);
    assert.match(first, /^[a-f0-9]{24}$/);
  });
});

describe("recommendation prompt", () => {
  it("sends the stored numbers, the screens it may link and the language", () => {
    const prompt = recommendationPrompt(readings, "es");
    assert.match(prompt.system, /Spanish/);
    assert.match(prompt.system, /5 to 8/);
    for (const screen of Object.keys(ACTION_SCREENS)) assert.match(prompt.system, new RegExp(`\\b${screen}\\b`));
    assert.match(prompt.user, /"score":72/);
    assert.match(prompt.user, /"keyword":"padaria campinas","arp":6.4/);
    assert.match(prompt.user, /"answeredPct":41/);
    assert.match(prompt.user, /"name":"Pão Bom"/);
  });
});

describe("reading the AI actions", () => {
  const action = (n: number, screen = "posts") => ({ title: `Action ${n}`, detail: `Because of reading ${n}.`, screen });

  it("keeps up to 8 actions with a known screen, in order, and links each to its screen", () => {
    const raw = JSON.stringify({ actions: [action(1, "profile"), action(2, "nowhere"), action(3, "reviews"), action(4), action(5, "grid"), action(6, "competitors"), action(7), action(8), action(9), action(10)] });
    const read = readActions(raw);
    assert.ok(read.ok);
    assert.deepEqual(read.actions.map((a) => a.title), ["Action 1", "Action 3", "Action 4", "Action 5", "Action 6", "Action 7", "Action 8", "Action 9"]);
    assert.equal(screenHref(read.actions[1].screen), "/app/reviews/all");
  });

  it("refuses an answer with fewer than 3 usable actions", () => {
    assert.deepEqual(readActions(JSON.stringify({ actions: [action(1), action(2)] })), { ok: false });
    assert.deepEqual(readActions("no json here"), { ok: false });
  });

  it("trims long titles and details", () => {
    const read = readActions(JSON.stringify({ actions: [{ title: "T".repeat(200), detail: "D ".repeat(300), screen: "posts" }, action(2), action(3)] }));
    assert.ok(read.ok);
    assert.ok(read.actions[0].title.length <= 100);
    assert.ok(read.actions[0].detail.length <= 300);
  });
});
