import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { itemsKey } from "./items-key";
import { ITEMS_MAX, keywordListCsv, mergeItems, parseKeywordPaste, readListName, removeItems, storedItems, withVolumes } from "./model";

describe("keyword list names", () => {
  it("trims, collapses spaces and refuses an empty or long name", () => {
    assert.equal(readListName("  Dentist   ideas "), "Dentist ideas");
    assert.equal(readListName(""), null);
    assert.equal(readListName("   "), null);
    assert.equal(readListName(42), null);
    assert.equal(readListName("x".repeat(81)), null);
    assert.equal(readListName("x".repeat(80)), "x".repeat(80));
  });
});

describe("pasting keywords", () => {
  it("reads one keyword per line and drops blanks and repeats that differ only in case or accents", () => {
    assert.deepEqual(parseKeywordPaste("dentista\n\n Dentista \nclínica dental\nclinica dental\r\nimplante"), [
      { keyword: "dentista", volume: null, cpc: null },
      { keyword: "clínica dental", volume: null, cpc: null },
      { keyword: "implante", volume: null, cpc: null },
    ]);
  });

  it("splits a single line on commas or semicolons", () => {
    assert.deepEqual(
      parseKeywordPaste("dentist, orthodontist; dental implants").map((i) => i.keyword),
      ["dentist", "orthodontist", "dental implants"],
    );
  });

  it("reads a CSV with a header and volume and CPC columns", () => {
    const csv = 'keyword,volume,cpc\n"dentist austin",1200,4.35\nemergency dentist,"1,300","$6.10"\nteeth whitening,,\n';
    assert.deepEqual(parseKeywordPaste(csv), [
      { keyword: "dentist austin", volume: 1200, cpc: 4.35 },
      { keyword: "emergency dentist", volume: 1300, cpc: 6.1 },
      { keyword: "teeth whitening", volume: null, cpc: null },
    ]);
  });

  it("reads tab and semicolon separated sheets with a decimal comma", () => {
    assert.deepEqual(parseKeywordPaste("palavra;volume;cpc\ndentista campinas;880;2,75"), [{ keyword: "dentista campinas", volume: 880, cpc: 2.75 }]);
    assert.deepEqual(parseKeywordPaste("dentista\t320\t1.5"), [{ keyword: "dentista", volume: 320, cpc: 1.5 }]);
  });

  it("cuts a keyword at 80 characters and ignores lines with only numbers", () => {
    const [first, ...rest] = parseKeywordPaste(`${"a".repeat(90)}\n123\n`);
    assert.equal(first!.keyword.length, 80);
    assert.deepEqual(rest, []);
  });
});

describe("adding and removing keywords", () => {
  it("adds new keywords, keeps the order, and fills a missing volume without wiping a known one", () => {
    const current = [
      { keyword: "dentist", volume: 900, cpc: 3 },
      { keyword: "orthodontist", volume: null, cpc: null },
    ];
    const merged = mergeItems(current, [
      { keyword: "Dentist", volume: null, cpc: null },
      { keyword: "orthodontist", volume: 140, cpc: 2.2 },
      { keyword: "dental implants", volume: null, cpc: null },
    ]);
    assert.deepEqual(merged.items, [
      { keyword: "dentist", volume: 900, cpc: 3 },
      { keyword: "orthodontist", volume: 140, cpc: 2.2 },
      { keyword: "dental implants", volume: null, cpc: null },
    ]);
    assert.equal(merged.added, 1);
    assert.equal(merged.skipped, 0);
  });

  it("stops at the list limit and counts what it skipped", () => {
    const full = Array.from({ length: ITEMS_MAX - 1 }, (_, i) => ({ keyword: `kw ${i}`, volume: null, cpc: null }));
    const merged = mergeItems(full, [
      { keyword: "one more", volume: null, cpc: null },
      { keyword: "too many", volume: null, cpc: null },
    ]);
    assert.equal(merged.items.length, ITEMS_MAX);
    assert.equal(merged.added, 1);
    assert.equal(merged.skipped, 1);
  });

  it("removes keywords ignoring case and accents", () => {
    const items = [
      { keyword: "clínica", volume: null, cpc: null },
      { keyword: "dentista", volume: null, cpc: null },
    ];
    assert.deepEqual(removeItems(items, ["CLINICA"]).map((i) => i.keyword), ["dentista"]);
  });

  it("writes volumes read later onto the matching keywords", () => {
    const items = [
      { keyword: "dentista", volume: null, cpc: null },
      { keyword: "clínica", volume: 10, cpc: null },
    ];
    const updated = withVolumes(items, [
      { keyword: "Dentista", volume: 880, cpc: 2.1 },
      { keyword: "clinica", volume: null, cpc: null },
    ]);
    assert.deepEqual(updated, [
      { keyword: "dentista", volume: 880, cpc: 2.1 },
      { keyword: "clínica", volume: 0, cpc: null },
    ]);
  });
});

describe("stored items", () => {
  it("reads only well formed rows and survives broken JSON", () => {
    assert.deepEqual(storedItems('[{"keyword":"a","volume":3,"cpc":null},{"keyword":5},{"keyword":"b","volume":"x","cpc":1.2}]'), [
      { keyword: "a", volume: 3, cpc: null },
      { keyword: "b", volume: null, cpc: 1.2 },
    ]);
    assert.deepEqual(storedItems("{"), []);
  });

  it("gives the same key to the same keywords in any order or case", () => {
    const a = itemsKey([{ keyword: "Dentist", volume: 1, cpc: null }, { keyword: "implants", volume: null, cpc: null }]);
    const b = itemsKey([{ keyword: "implants", volume: 5, cpc: 2 }, { keyword: "dentist", volume: null, cpc: null }]);
    assert.equal(a, b);
    assert.notEqual(a, itemsKey([{ keyword: "dentist", volume: null, cpc: null }]));
  });
});

describe("CSV export", () => {
  it("writes a header, quotes cells with commas or quotes, and blanks unknown numbers", () => {
    const csv = keywordListCsv(
      [
        { keyword: "dentist, austin", volume: 1200, cpc: 4.35 },
        { keyword: 'the "best" dentist', volume: null, cpc: null },
      ],
      new Map([["dentist, austin", { cluster: "dentist", intent: "local" }]]),
      { keyword: "Keyword", volume: "Volume", cpc: "CPC", cluster: "Cluster", intent: "Intent" },
      (intent) => `intent:${intent}`,
    );
    assert.equal(csv, 'Keyword,Volume,CPC,Cluster,Intent\r\n"dentist, austin",1200,4.35,dentist,intent:local\r\n"the ""best"" dentist",,,,\r\n');
  });

  it("neutralizes cells that a spreadsheet would read as a formula", () => {
    const csv = keywordListCsv([{ keyword: "=HYPERLINK(1)", volume: null, cpc: null }], new Map(), { keyword: "k", volume: "v", cpc: "c", cluster: "g", intent: "i" }, String);
    assert.match(csv, /\r\n'=HYPERLINK\(1\),,,,\r\n$/);
  });
});
