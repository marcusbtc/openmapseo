import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readExtensionList } from "./extension-list";

const item = {
  name: "Odonto Oriente",
  rating: 5,
  reviewCount: 199,
  category: "Dentista",
  address: "Av. T-63, 1",
  phone: "+55 62 3333-4444",
  website: "https://odonto.example/",
  mapsLink: "https://www.google.com/maps/search/?api=1&query=Odonto%20Oriente&query_place_id=ChIJ55_hgHzxXpMR_-YwNESzqgA",
  cid: "48047445637603071",
  placeId: "ChIJ55_hgHzxXpMR_-YwNESzqgA",
};

describe("a Maps list sent by the extension", () => {
  it("becomes lead businesses with the Place ID as id", () => {
    const read = readExtensionList({ search: "dentista goiania", items: [item] });
    assert.ok(read.ok);
    assert.equal(read.search, "dentista goiania");
    assert.equal(read.duplicates, 0);
    assert.deepEqual(read.items, [
      {
        id: "ChIJ55_hgHzxXpMR_-YwNESzqgA",
        name: "Odonto Oriente",
        category: "Dentista",
        address: "Av. T-63, 1",
        phone: "+55 62 3333-4444",
        site: "https://odonto.example/",
        rating: 5,
        reviewCount: 199,
        claimed: null,
        placeId: "ChIJ55_hgHzxXpMR_-YwNESzqgA",
        mapsLink: item.mapsLink,
      },
    ]);
    assert.match(read.key, /^maps-list:[0-9a-f]{32}$/);
  });

  it("drops repeats by CID, by Place ID and by name plus address", () => {
    const read = readExtensionList({
      search: "dentista",
      items: [
        item,
        { ...item, placeId: null },
        { ...item, cid: null, name: "Other name" },
        { ...item, cid: null, placeId: null, name: "Loja", address: "Rua 1" },
        { ...item, cid: null, placeId: null, name: "LOJA", address: "rua 1", mapsLink: "" },
        { ...item, cid: "7", placeId: null, name: "Nova", address: "Rua 2", mapsLink: "" },
      ],
    });
    assert.ok(read.ok);
    assert.deepEqual(
      read.items.map((b) => [b.id, b.mapsLink]),
      [
        ["ChIJ55_hgHzxXpMR_-YwNESzqgA", item.mapsLink],
        ["name:loja|rua 1", item.mapsLink],
        ["cid:7", "https://www.google.com/maps?cid=7"],
      ],
    );
    assert.equal(read.duplicates, 3);
  });

  it("gives the same key to the same list, so sending it twice keeps one list", () => {
    const a = readExtensionList({ search: "dentista", items: [item] });
    const b = readExtensionList({ search: "dentista", items: [item, item] });
    const c = readExtensionList({ search: "padaria", items: [item] });
    assert.ok(a.ok && b.ok && c.ok);
    assert.equal(a.key, b.key);
    assert.notEqual(a.key, c.key);
  });

  it("clears links that do not point where they should", () => {
    const read = readExtensionList({ search: null, items: [{ ...item, website: "javascript:alert(1)", mapsLink: "https://evil.example/maps" }] });
    assert.ok(read.ok);
    assert.equal(read.search, "");
    assert.equal(read.items[0]!.site, "");
    assert.equal(read.items[0]!.mapsLink, "https://www.google.com/maps/search/?api=1&query=Odonto%20Oriente&query_place_id=ChIJ55_hgHzxXpMR_-YwNESzqgA");
    const withoutPlace = readExtensionList({ search: "x", items: [{ ...item, placeId: null, mapsLink: "https://evil.example/maps" }] });
    assert.ok(withoutPlace.ok);
    assert.equal(withoutPlace.items[0]!.mapsLink, "https://www.google.com/maps?cid=48047445637603071");
  });

  it("refuses an empty list, more than 120 businesses, unknown fields and markup", () => {
    for (const body of [
      null,
      { search: "x", items: [] },
      { search: "x", items: Array.from({ length: 121 }, (_, i) => ({ ...item, cid: String(i), placeId: null })) },
      { search: "x", items: [{ ...item, html: "<div>" }] },
      { search: "x", items: [{ ...item, name: "<b>x</b>" }] },
      { search: "x", items: [{ ...item, rating: 7 }] },
      { search: "x", items: [{ ...item, name: "" }] },
      { search: "x", items: [item], extra: true },
    ]) {
      assert.deepEqual(readExtensionList(body), { ok: false, code: "body" });
    }
  });
});
