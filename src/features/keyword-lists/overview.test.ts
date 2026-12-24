import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clusterKeywords } from "./cluster";
import { listNumbers, matching, nextStep, shownRank, wordGroups, type WordPosition } from "./overview";

const item = (keyword: string, volume: number | null = null) => ({ keyword, volume, cpc: null });
const position = (rank: number | null): WordPosition => ({ readingId: `reading-${rank}`, rank, top3Percent: 0, readOn: "Dec 1" });
const EVERYTHING = { readVolume: true, measure: true, schedule: true };

describe("the numbers of a list", () => {
  it("adds up the searches and counts the ranks without looking at accents or case", () => {
    const items = [item("Implante Dentário", 100), item("dentista", 50), item("canal")];
    assert.deepEqual(listNumbers(items, { "implante dentario": position(3), dentista: position(4) }), { words: 3, searches: 150, withVolume: 2, measured: 2, inTop3: 1 });
  });

  it("shows no rank for an average past the first 20", () => {
    assert.equal(shownRank(2.4), 2);
    assert.equal(shownRank(20.4), 20);
    assert.equal(shownRank(20.6), null);
    assert.equal(shownRank(21), null);
  });
});

describe("the next step of a list", () => {
  const items = [item("dentist", 50), item("dental implants", 900)];

  it("goes from searches to a first rank, then a schedule, then the weakest popular keyword", () => {
    assert.deepEqual(nextStep([item("dentist"), item("canal")], {}, false, EVERYTHING), { kind: "volume" });
    assert.deepEqual(nextStep(items, {}, false, EVERYTHING), { kind: "measure", item: items[1] });
    const positions = { dentist: position(7), "dental implants": position(2) };
    assert.deepEqual(nextStep(items, positions, false, EVERYTHING), { kind: "schedule" });
    assert.deepEqual(nextStep(items, positions, true, EVERYTHING), { kind: "improve", item: items[0], position: positions.dentist });
    assert.equal(nextStep(items, { dentist: position(1) }, true, EVERYTHING), null);
  });

  it("never offers what the person or the server cannot do", () => {
    assert.equal(nextStep([], {}, false, EVERYTHING), null);
    assert.equal(nextStep([item("dentist")], {}, false, { readVolume: false, measure: false, schedule: false }), null);
    assert.equal(nextStep(items, { dentist: position(null) }, false, { ...EVERYTHING, schedule: false })?.kind, "improve");
  });
});

describe("the topics on the screen", () => {
  it("puts keywords that share no topic together at the end, with the most searched first", () => {
    const items = [item("invisalign", 10), item("teeth whitening", 20), item("teeth whitening price", 90), item("root canal", 40)];
    const groups = wordGroups(items, clusterKeywords(items, { city: null }), true);
    assert.deepEqual(
      groups.map((g) => [g.name, g.items.map((i) => i.keyword), g.searches]),
      [
        ["teeth whitening", ["teeth whitening price", "teeth whitening"], 110],
        ["", ["root canal", "invisalign"], 50],
      ],
    );
  });

  it("keeps an AI topic of one keyword and drops topics the search leaves empty", () => {
    const clusters = [
      { name: "Straightening", intent: "general" as const, keywords: ["invisalign"], volume: 10 },
      { name: "Canal", intent: "general" as const, keywords: ["root canal"], volume: 40 },
    ];
    const items = matching([item("Invisalign", 10), item("root canal", 40)], "INVIS");
    assert.deepEqual(wordGroups(items, clusters, false).map((g) => g.name), ["Straightening"]);
  });
});
