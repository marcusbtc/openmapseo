import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  DESCRIPTION_MAX,
  ITEMS_MAX,
  SAMPLE_OFFERS,
  isOfferKind,
  filter,
  initials,
  itemDe,
  readInput,
  offersOf,
  removeItem,
  summarize,
  saveItem,
  type OfferItem,
} from "./model";

const item = (id: string, extra: Partial<OfferItem> = {}): OfferItem => ({ id, name: `Item ${id}`, description: "", price: "", photos: 0, onGoogle: false, ...extra });

describe("offers: input", () => {
  it("trims spaces and asks for a name", () => {
    assert.deepEqual(readInput({ name: "  Banho   e tosa ", description: " Corte\r\nunhas ", price: " ₲ 1 " }), {
      ok: true,
      input: { name: "Banho e tosa", description: "Corte\nunhas", price: "₲ 1" },
    });
    assert.deepEqual(readInput({ name: "   " }), { ok: false, erro: "nome_vazio" });
    assert.deepEqual(readInput(null), { ok: false, erro: "nome_vazio" });
  });

  it("respects the size limits", () => {
    assert.deepEqual(readInput({ name: "x".repeat(141) }), { ok: false, erro: "nome_longo" });
    assert.deepEqual(readInput({ name: "a", description: "x".repeat(DESCRIPTION_MAX + 1) }), { ok: false, erro: "descricao_longa" });
    assert.equal(readInput({ name: "a", description: "x".repeat(DESCRIPTION_MAX) }).ok, true);
    assert.deepEqual(readInput({ name: "a", price: "x".repeat(61) }), { ok: false, erro: "preco_longo" });
  });

  it("recognizes only the two kinds", () => {
    assert.equal(isOfferKind("products"), true);
    assert.equal(isOfferKind("services"), true);
    assert.equal(isOfferKind("categorias"), false);
  });
});

describe("offers: what is stored", () => {
  it("keeps the address of a stored product photo and drops any other", () => {
    const photo = "/api/uploads/products/photo-1.jpg";
    assert.equal(itemDe(item("a", { photo }))?.photo, photo);
    for (const other of ["https://example.com/a.jpg", "/api/uploads/products/../posts/a.jpg", "javascript:alert(1)"]) assert.equal(itemDe(item("a", { photo: other }))?.photo, undefined);
  });

  it("reads the lists and rejects what it does not understand", () => {
    assert.deepEqual(offersOf({}), { products: [], services: [] });
    assert.deepEqual(offersOf({ products: [item("a")] })?.products.map((i) => i.id), ["a"]);
    assert.equal(offersOf({ products: [item("a"), item("a")] }), null);
    assert.equal(offersOf({ products: "x" }), null);
    assert.equal(offersOf([]), null);
    assert.equal(itemDe({ ...item("../x") }), null);
    assert.equal(itemDe({ ...item("a"), photos: -1 })?.photos, 0);
    assert.equal(itemDe({ ...item("a"), onGoogle: "sim" })?.onGoogle, false);
  });

  it("the sample passes its own validation", () => {
    assert.deepEqual(offersOf(SAMPLE_OFFERS), SAMPLE_OFFERS);
    assert.equal(SAMPLE_OFFERS.products.length, 3);
    assert.equal(SAMPLE_OFFERS.services.length, 4);
  });
});

describe("offers: changing the list", () => {
  const input = { name: "Novo", description: "d", price: "p" };

  it("creates at the end, without photos and off Google", () => {
    const list = saveItem([item("a")], null, input, "b");
    assert.deepEqual(list?.at(-1), { id: "b", ...input, photos: 0, onGoogle: false });
  });

  it("edits keeping the photos and the Google state", () => {
    const list = saveItem([item("a", { photos: 3, onGoogle: true })], "a", input, "zz");
    assert.deepEqual(list, [{ id: "a", ...input, photos: 3, onGoogle: true }]);
    assert.equal(saveItem([item("a")], "x", input, "zz"), null);
  });

  it("does not go over the item limit", () => {
    const full = Array.from({ length: ITEMS_MAX }, (_, n) => item(`i${n}`));
    assert.equal(saveItem(full, null, input, "novo"), null);
  });

  it("removes only what exists", () => {
    assert.deepEqual(removeItem([item("a"), item("b")], "a")?.map((i) => i.id), ["b"]);
    assert.equal(removeItem([item("a")], "x"), null);
  });
});

describe("offers: summary and search", () => {
  it("counts what the design shows", () => {
    assert.deepEqual(summarize(SAMPLE_OFFERS.services), { listed: 4, onGoogle: 2, offGoogle: 2, withoutDescription: 1, withoutPhotos: 3 });
    assert.deepEqual(summarize([]), { listed: 0, onGoogle: 0, offGoogle: 0, withoutDescription: 0, withoutPhotos: 0 });
  });

  it("searches without accents and case, in the name and the description", () => {
    assert.deepEqual(filter(SAMPLE_OFFERS.services, "ASUNCION").map((i) => i.id), ["ex-entrega"]);
    assert.deepEqual(filter(SAMPLE_OFFERS.services, "  ").length, 4);
    assert.deepEqual(filter(SAMPLE_OFFERS.products, "litter").map((i) => i.id), ["ex-areia"]);
  });

  it("takes the initials", () => {
    assert.equal(initials("banho e tosa"), "BA");
    assert.equal(initials("(?)"), "?");
  });
});
