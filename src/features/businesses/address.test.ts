import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { businessInAddress, BUSINESS_SCREENS, isBusinessScreen, pickedAddress, withBusiness, type AddressQuery } from "./address";

const query = (text = ""): AddressQuery => new URLSearchParams(text);

describe("the business in the address of a screen", () => {
  it("names only screens that exist", () => {
    const missing = BUSINESS_SCREENS.filter((screen) => !existsSync(fileURLToPath(new URL(`../../app${screen}/page.tsx`, import.meta.url))));
    assert.deepEqual(missing, []);
  });

  it("reads it from the query, or from the path when the path names it", () => {
    assert.equal(businessInAddress("/app/reviews", query("business=b")), "b");
    assert.equal(businessInAddress("/app/reviews", query()), null);
    assert.equal(businessInAddress("/app/profile-protection/b", query()), "b");
    assert.equal(businessInAddress("/app/profile-protection", query()), null);
  });

  it("goes into every link to a screen of one business, and only there", () => {
    assert.equal(withBusiness("/app/grid", "b"), "/app/grid?business=b");
    assert.equal(withBusiness("/app", "b"), "/app?business=b");
    assert.equal(withBusiness("/app/grid?r=9#map", "b"), "/app/grid?r=9&business=b#map");
    assert.equal(withBusiness("/app/grid/scheduled/123", "b"), "/app/grid/scheduled/123?business=b");
    for (const other of ["/app/team", "/app/locations", "/app/reviews/all", "/setup/business", "https://example.com/app/grid", "#top", "/app/grid/9/pdf", "/app/profile-protection/a"]) assert.equal(withBusiness(other, "b"), other);
  });

  it("never replaces the business a link already names", () => {
    assert.equal(withBusiness("/app/grid?business=a", "b"), "/app/grid?business=a");
    assert.equal(withBusiness("/app/grid", null), "/app/grid");
  });

  it("knows which screens show one business", () => {
    assert.ok(isBusinessScreen("/app/grid/scheduled/123"));
    assert.ok(isBusinessScreen("/app/grid/scheduled/new"));
    assert.ok(!isBusinessScreen("/app/team"));
    assert.ok(!isBusinessScreen("/app/reviews/all"));
  });
});

describe("the address after a person picks another business", () => {
  it("stays on the same screen and drops what belonged to the business before", () => {
    assert.equal(pickedAddress("/app/grid", query("r=9&business=a"), "b"), "/app/grid?business=b");
    assert.equal(pickedAddress("/app/health", query("reading=1&business=a&page=2"), "b"), "/app/health?business=b");
  });

  it("keeps the period and the goal of the insights", () => {
    assert.equal(pickedAddress("/app/insights", query("p=90&meta=calls&x=1&business=a"), "b"), "/app/insights?p=90&meta=calls&business=b");
  });

  it("goes from the detail of one business to the same place in the other", () => {
    assert.equal(pickedAddress("/app/profile-protection/a", query(), "b"), "/app/profile-protection/b");
    assert.equal(pickedAddress("/app/grid/scheduled/123", query("business=a"), "b"), "/app/grid/scheduled?business=b");
    assert.equal(pickedAddress("/app/grid/scheduled/new", query("business=a&q=dentist"), "b"), "/app/grid/scheduled/new?business=b");
  });

  it("keeps what the person looked for outside the business", () => {
    assert.equal(pickedAddress("/app/leads", query("list=9&term=dentist&city=Austin&business=a"), "b"), "/app/leads?list=9&term=dentist&business=b");
    assert.equal(pickedAddress("/app/pre-analysis", query("placeId=p1&depth=full&business=a"), "b"), "/app/pre-analysis?placeId=p1&depth=full&business=b");
    assert.equal(pickedAddress("/app/prospect-proposals", query("from=s1&business=a"), "b"), "/app/prospect-proposals?business=b");
  });

  it("keeps the single view of Home on the business that was picked", () => {
    assert.equal(pickedAddress("/app", query("perfil=a&business=a"), "b"), "/app?perfil=b&business=b");
    assert.equal(pickedAddress("/app", query("business=a"), "b"), "/app?business=b");
  });

  it("leaves a screen of the whole account where it is", () => {
    assert.equal(pickedAddress("/app/team", query("tab=2"), "b"), null);
  });
});
