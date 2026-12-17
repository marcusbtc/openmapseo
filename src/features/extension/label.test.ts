import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { accountLabel } from "./label";

describe("account label", () => {
  it("uses the business name when it was filled in", () => {
    assert.equal(accountLabel("Pet Shop do Lago", "Ana"), "Pet Shop do Lago");
  });

  it("falls back to the person's name when the business kept the product name or is empty", () => {
    assert.equal(accountLabel("OPENGBP", "Ana"), "Ana");
    assert.equal(accountLabel("  Open Map SEO ", "Ana"), "Ana");
    assert.equal(accountLabel("", "Ana Souza"), "Ana Souza");
  });

  it("never returns an email, neither the business's nor the person's", () => {
    assert.equal(accountLabel("OPENGBP", "dona@exemplo.com"), "OPENGBP");
    assert.equal(accountLabel("dona@exemplo.com", "Ana"), "Ana");
    assert.doesNotMatch(accountLabel("dona@exemplo.com", "outra@exemplo.com"), /@/);
  });

  it("is never empty when the only names on file are emails", () => {
    assert.equal(accountLabel("dona@exemplo.com", "outra@exemplo.com"), "outra");
    assert.equal(accountLabel("dona@exemplo.com", null), "dona");
    assert.equal(accountLabel("", "qa@example.com"), "qa");
    assert.equal(accountLabel(null, null), "");
  });
});
