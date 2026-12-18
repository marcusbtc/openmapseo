import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fieldDiffs, needsReverification, readFieldsInput, wantedValues } from "./model";

const LIVE = {
  title: "Padaria Bella",
  phone: { primaryPhone: "(11) 4000-1000", additionalPhones: ["11 4000-2000"] },
  website: "https://bella.example/",
  categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" }, additionalCategories: [{ name: "categories/gcid:cafe", displayName: "Cafe" }] },
};

describe("profile edit description", () => {
  it("reads the description, keeps its paragraphs and compares it with Google", () => {
    const read = readFieldsInput({ description: "  We bake bread every morning.\r\n\r\n\r\nCakes to order.  " });
    assert.ok(read.ok);
    assert.deepEqual(read.input, { description: "We bake bread every morning.\n\nCakes to order." });
    const live = { ...LIVE, description: "Old text" };
    assert.deepEqual(fieldDiffs(live, wantedValues(read.input, live)), [{ field: "description", before: "Old text", after: "We bake bread every morning.\n\nCakes to order." }]);
    assert.equal(needsReverification(fieldDiffs(live, wantedValues(read.input, live))), false);
  });

  it("refuses a description Google would refuse", () => {
    const code = (raw: unknown) => {
      const r = readFieldsInput(raw);
      return r.ok ? "ok" : r.error;
    };
    assert.equal(code({ description: "   " }), "description_empty");
    assert.equal(code({ description: "x".repeat(751) }), "description_long");
    assert.equal(code({ description: "Fresh bread daily. Visit www.bella.example for the menu." }), "description_rules");
    assert.equal(code({ description: "Fresh bread daily, call 11 4000 1000." }), "description_rules");
  });
});

describe("profile edit input", () => {
  it("reads the four fields, trims them and accepts category ids with or without the prefix", () => {
    const read = readFieldsInput({ title: "  Padaria  Bella Nova ", phone: " +55 11 4000-3000 ", website: "bella.example/novo", primaryCategory: { name: "gcid:cake_shop", displayName: "Cake shop" }, additionalCategories: [{ name: "categories/gcid:cafe" }] });
    assert.ok(read.ok);
    assert.deepEqual(read.input, {
      title: "Padaria Bella Nova",
      phone: "+55 11 4000-3000",
      website: "https://bella.example/novo",
      primaryCategory: { name: "categories/gcid:cake_shop", displayName: "Cake shop" },
      additionalCategories: [{ name: "categories/gcid:cafe", displayName: null }],
    });
  });

  it("refuses what Google would refuse, with a code per problem", () => {
    const code = (raw: unknown) => {
      const r = readFieldsInput(raw);
      return r.ok ? "ok" : r.error;
    };
    assert.equal(code({}), "nothing");
    assert.equal(code({ title: "   " }), "title_empty");
    assert.equal(code({ title: "x".repeat(101) }), "title_long");
    assert.equal(code({ phone: "call me" }), "phone_invalid");
    assert.equal(code({ phone: "12" }), "phone_invalid");
    assert.equal(code({ website: "ftp://bella.example" }), "website_invalid");
    assert.equal(code({ website: "not a site" }), "website_invalid");
    assert.equal(code({ primaryCategory: { name: "bakery" } }), "category_invalid");
    assert.equal(code({ additionalCategories: Array.from({ length: 10 }, (_, n) => ({ name: `gcid:c${n}` })) }), "categories_many");
    assert.equal(code({ primaryCategory: { name: "gcid:cafe" }, additionalCategories: [{ name: "categories/gcid:cafe" }] }), "category_repeated");
    assert.equal(code({ phone: "", website: "" }), "ok");
  });
});

describe("profile edit diff", () => {
  it("keeps the extra phones and the untouched category half, and lists only what changes", () => {
    const read = readFieldsInput({ title: "Padaria Bella", phone: "(11) 4000-3000", website: "https://BELLA.example", additionalCategories: [{ name: "gcid:cake_shop", displayName: "Cake shop" }] });
    assert.ok(read.ok);
    const wanted = wantedValues(read.input, LIVE);
    assert.deepEqual(wanted.phone, { primaryPhone: "(11) 4000-3000", additionalPhones: ["11 4000-2000"] });
    assert.deepEqual(wanted.categories, { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" }, additionalCategories: [{ name: "categories/gcid:cake_shop", displayName: "Cake shop" }] });
    const diffs = fieldDiffs(LIVE, wanted);
    assert.deepEqual(
      diffs.map((d) => d.field),
      ["phone", "categories"],
    );
    assert.deepEqual(diffs[0], { field: "phone", before: LIVE.phone, after: wanted.phone });
    assert.equal(needsReverification(diffs), false);
  });

  it("flags a name change for re-verification and clears a website sent empty", () => {
    const read = readFieldsInput({ title: "Bella Pães", website: "" });
    assert.ok(read.ok);
    const diffs = fieldDiffs(LIVE, wantedValues(read.input, LIVE));
    assert.deepEqual(
      diffs.map((d) => [d.field, d.after]),
      [
        ["title", "Bella Pães"],
        ["website", null],
      ],
    );
    assert.equal(needsReverification(diffs), true);
  });

  it("drops the new primary category from the additional ones", () => {
    const read = readFieldsInput({ primaryCategory: { name: "gcid:cafe", displayName: "Cafe" } });
    assert.ok(read.ok);
    assert.deepEqual(wantedValues(read.input, LIVE).categories, { primaryCategory: { name: "categories/gcid:cafe", displayName: "Cafe" }, additionalCategories: [] });
  });
});
