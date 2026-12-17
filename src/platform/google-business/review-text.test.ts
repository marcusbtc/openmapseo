import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { originalReviewText } from "./review-text";

describe("review text", () => {
  it("keeps what the customer wrote and drops the machine translation after it", () => {
    assert.equal(originalReviewText("Atendimento rápido.\n\n(Translated by Google)\nFast service."), "Atendimento rápido.");
    assert.equal(originalReviewText("Atendimento rápido. (Translated by Google) Fast service."), "Atendimento rápido.");
  });

  it("takes the original when the translation comes first", () => {
    assert.equal(originalReviewText("(Translated by Google) Fast service.\n\n(Original)\nAtendimento rápido."), "Atendimento rápido.");
  });

  it("leaves a plain or empty text alone", () => {
    assert.equal(originalReviewText("  Great bakery  "), "Great bakery");
    assert.equal(originalReviewText(""), "");
  });
});
