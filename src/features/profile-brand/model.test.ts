import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EMPTY_PROFILE_BRAND, IMAGE_STYLE_MAX, isStarted, readReferences, REFERENCES_MAX, showsOnReports, validateProfileBrand } from "./model";

describe("the brand of a business", () => {
  it("cleans what the form sends and names the field that is wrong", () => {
    assert.deepEqual(validateProfileBrand({ color: " #1f6e8c ", accent: "", imageStyle: " soft  light ", onReports: "on" }), {
      ok: true,
      fields: { color: "#1F6E8C", accent: null, imageStyle: "soft light", onReports: true },
    });
    assert.deepEqual(validateProfileBrand({ color: "blue" }), { ok: false, field: "color" });
    assert.deepEqual(validateProfileBrand({ accent: "#12" }), { ok: false, field: "accent" });
    const long = validateProfileBrand({ imageStyle: "soft light ".repeat(100) });
    assert.ok(long.ok && long.fields.imageStyle!.length <= IMAGE_STYLE_MAX);
  });

  it("refuses a style that would make every image fail", () => {
    for (const imageStyle of ["A cup with the Starbucks logo", "Selfie with Taylor Swift", "A sign that says open"]) assert.deepEqual(validateProfileBrand({ imageStyle }), { ok: false, field: "imageStyle" }, imageStyle);
    assert.ok(validateProfileBrand({ imageStyle: "Cosy" }).ok);
  });

  it("keeps a field that was not sent", () => {
    const current = { ...EMPTY_PROFILE_BRAND, color: "#112233", imageStyle: "Bright", onReports: true };
    assert.deepEqual(validateProfileBrand({ accent: "#445566" }, current), { ok: true, fields: { color: "#112233", accent: "#445566", imageStyle: "Bright", onReports: true } });
  });

  it("reads only stored photos, up to the limit", () => {
    const stored = Array.from({ length: REFERENCES_MAX + 2 }, (_, i) => `/api/uploads/profile-brand/${i}.webp`);
    assert.equal(readReferences(JSON.stringify(stored)).length, REFERENCES_MAX);
    assert.deepEqual(readReferences(JSON.stringify(["https://elsewhere.example/a.png", 4])), []);
    assert.deepEqual(readReferences("broken"), []);
  });

  it("goes on reports only with something to show", () => {
    assert.equal(showsOnReports({ logoUrl: null, color: null, onReports: true }), false);
    assert.equal(showsOnReports({ logoUrl: null, color: "#112233", onReports: true }), true);
    assert.equal(showsOnReports({ logoUrl: "/a", color: "#112233", onReports: false }), false);
    assert.equal(isStarted(EMPTY_PROFILE_BRAND), false);
    assert.equal(isStarted({ ...EMPTY_PROFILE_BRAND, accent: "#112233" }), true);
  });
});
