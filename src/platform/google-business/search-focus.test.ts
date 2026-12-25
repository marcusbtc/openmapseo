import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ScSearch } from "./search-console-api";
import { mostShownPages, searchFocus } from "./search-focus";

const search = (query: string, clicks: number, impressions: number, position: number, positionBefore: number | null = position): ScSearch => ({ query, clicks, impressions, ctr: clicks / impressions, position, positionBefore });
const NO_PAGES = new Map<string, string>();
const kinds = (searches: ScSearch[]) => searchFocus(searches, NO_PAGES).map((focus) => [focus.kind, focus.search.query]);

describe("Search Console: where to start", () => {
  it("takes one search of each kind before a second one of the same kind", () => {
    const found = kinds([search("bakery near me", 3, 900, 4), search("bread shop", 2, 800, 6), search("birthday cake", 5, 400, 12), search("sourdough", 9, 60, 9, 4)]);
    assert.deepEqual(found, [
      ["fewClicks", "bakery near me"],
      ["nearFirstPage", "birthday cake"],
      ["lostPlaces", "sourdough"],
    ]);
  });

  it("fills the three places with the kinds there are, and never repeats a search", () => {
    const both = search("bread shop", 1, 800, 9, 3);
    assert.deepEqual(kinds([both, search("bakery near me", 3, 900, 4)]), [
      ["fewClicks", "bakery near me"],
      ["lostPlaces", "bread shop"],
    ]);
    assert.equal(kinds(["a", "b", "c", "d"].map((name) => search(name, 0, 100, 5))).length, 3);
  });

  it("does not ask for a better title when the search is past the first page", () => {
    assert.deepEqual(kinds([search("birthday cake", 0, 400, 14)]), [["nearFirstPage", "birthday cake"]]);
  });

  it("leaves out searches with clicks, with few impressions or far from the first page", () => {
    assert.deepEqual(kinds([search("bakery", 90, 900, 2), search("rare", 0, 9, 5, 1), search("far", 0, 900, 34), search("new", 0, 900, 34, null)]), []);
  });

  it("links the page Google showed most for the search", () => {
    const row = (query: string, page: string, impressions: number) => ({ keys: [query, page], clicks: 0, impressions, ctr: 0, position: 5 });
    const pages = mostShownPages([row("bread shop", "https://a.example/old", 10), row("bread shop", "https://a.example/bread", 90)]);
    assert.equal(searchFocus([search("bread shop", 0, 100, 5)], pages)[0]?.page, "https://a.example/bread");
    assert.equal(searchFocus([search("cake", 0, 100, 5)], pages)[0]?.page, null);
  });
});
