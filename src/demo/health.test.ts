import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { screenTitle } from "./health";

describe("screen titles", () => {
  it("builds the title with the screen name", () => {
    assert.equal(screenTitle("Health"), "Health · Open Map SEO");
    assert.equal(screenTitle("Saúde"), "Saúde · Open Map SEO");
    assert.equal(screenTitle("Salud"), "Salud · Open Map SEO");
    assert.equal(screenTitle("Demo"), "Demo · Open Map SEO");
    assert.notEqual(screenTitle("Health"), "Open Map SEO · Open Map SEO");
  });
});
