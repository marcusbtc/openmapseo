import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clusterKeywords } from "./cluster";
import { bandCounts, filterCounts, listNumbers, openWord, shownRank, shownWords, topicGroups, type WordChoice, type WordPosition } from "./overview";

const item = (keyword: string, volume: number | null = null) => ({ keyword, volume, cpc: null });
const position = (rank: number | null): WordPosition => ({
  readingId: `reading-${rank}`,
  rank,
  top3Percent: 0,
  readOn: "Dec 1",
  change: null,
  map: { size: 3, spacing: 1_000, center: null, business: null, pins: [] },
});
const names = (items: readonly { keyword: string }[]) => items.map(({ keyword }) => keyword);
const EVERYTHING: WordChoice = { filter: "all", topic: null, search: "" };

const items = [item("dentist", 50), item("Implante Dentário", 900), item("root canal", 400), item("braces")];
const positions = { "implante dentario": position(4), dentist: position(3), "root canal": position(null) };

describe("the numbers of a list", () => {
  it("add up the searches and count the ranks without looking at accents or case", () => {
    assert.deepEqual(listNumbers(items, positions), { words: 4, searches: 1350, withoutVolume: 1, measured: 3, inTop3: 1 });
    assert.deepEqual(filterCounts(items, positions), { all: 4, top3: 1, behind: 2, unmeasured: 1 });
  });

  it("show no rank for an average past the first 20", () => {
    assert.equal(shownRank(2.4), 2);
    assert.equal(shownRank(20.4), 20);
    assert.equal(shownRank(20.6), null);
    assert.equal(shownRank(21), null);
  });

  it("count the points of a map by band", () => {
    const pins = (["topo", "topo", "fora"] as const).map((band, column) => ({ row: 0, column, rank: null, band }));
    assert.deepEqual(bandCounts(pins), { topo: 2, meio: 0, fundo: 0, fora: 1 });
  });
});

describe("the keywords beside the map", () => {
  it("come with the most searched first, and the filters and the search narrow them", () => {
    assert.deepEqual(names(shownWords(items, positions, EVERYTHING)), ["Implante Dentário", "root canal", "dentist", "braces"]);
    assert.deepEqual(names(shownWords(items, positions, { ...EVERYTHING, filter: "behind" })), ["Implante Dentário", "root canal"]);
    assert.deepEqual(names(shownWords(items, positions, { ...EVERYTHING, search: "dentario" })), ["Implante Dentário"]);
    assert.deepEqual(names(shownWords(items, positions, { ...EVERYTHING, topic: { name: "teeth", items: [items[0]!, items[3]!] } })), ["dentist", "braces"]);
  });

  it("open the chosen one, or the most searched one that has a map", () => {
    const shown = shownWords(items, positions, EVERYTHING);
    assert.equal(openWord(shown, positions, "braces")?.keyword, "braces");
    assert.equal(openWord(shown, { dentist: position(3) }, null)?.keyword, "dentist");
    assert.equal(openWord(shown, {}, null)?.keyword, "Implante Dentário");
    assert.equal(openWord(shown, {}, "gone")?.keyword, "Implante Dentário");
    assert.equal(openWord([], positions, null), null);
  });
});

describe("the topics of a list", () => {
  it("join the keywords that share no topic at the end", () => {
    const words = [item("invisalign", 10), item("teeth whitening", 20), item("teeth whitening price", 90), item("root canal", 40)];
    const groups = topicGroups(words, clusterKeywords(words, { city: null }));
    assert.deepEqual(groups.map((group) => group.name), ["teeth whitening", ""]);
    assert.deepEqual(names(groups[1]!.items).sort(), ["invisalign", "root canal"]);
  });

  it("offer nothing when no two keywords share one", () => {
    const words = [item("invisalign"), item("root canal")];
    assert.deepEqual(topicGroups(words, clusterKeywords(words, { city: null })), []);
  });
});
