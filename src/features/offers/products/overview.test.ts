import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { OfferItem } from "@/features/offers/model";

import { gapsOf, photoFileName, productsOverview, stateOf, stepFor } from "./overview";

const PHOTO = "/api/uploads/products/photo-1.jpg";
const item = (id: string, extra: Partial<OfferItem> = {}): OfferItem => ({ id, name: `Item ${id}`, description: "Good", price: "", photos: 1, onGoogle: false, photo: PHOTO, ...extra });
const noPhoto = item("a", { photo: undefined });
const bare = item("b", { photo: undefined, description: "" });
const ready = item("c");
const published = item("d", { onGoogle: true, description: "", price: "3" });

describe("products: what each one needs", () => {
  it("asks for the photo and the description, never for the price", () => {
    assert.deepEqual([noPhoto, bare, ready].map(gapsOf), [["photo"], ["photo", "description"], []]);
    assert.deepEqual([noPhoto, ready, published].map(stateOf), ["incomplete", "ready", "published"]);
  });

  it("picks the next step", () => {
    assert.deepEqual([null, noPhoto, item("e", { description: "" }), ready, published].map(stepFor), ["first", "photo", "description", "publish", "more"]);
  });
});

describe("products: the numbers of the screen", () => {
  it("counts the marks and puts the closest to ready first", () => {
    const items = [bare, noPhoto, published, ready];
    const { queue, ...counts } = productsOverview(items);
    assert.deepEqual(counts, { total: 4, published: 1, ready: 1, incomplete: 2, withPhoto: 2, withDescription: 2, withPrice: 1 });
    assert.deepEqual(queue.map((one) => one.id), ["c", "a", "b"]);
    assert.deepEqual(items.map((one) => one.id), ["b", "a", "d", "c"]);
  });
});

describe("products: the name of the downloaded photo", () => {
  it("comes from the product name", () => {
    assert.equal(photoFileName("Pão de açúcar 1/2 kg"), "pao-de-acucar-1-2-kg.jpg");
    assert.equal(photoFileName("寿司"), "product.jpg");
  });
});
