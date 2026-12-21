import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { presentTranslator } from "./copy";

describe("present copy", () => {
  it("says one review in the singular for a competitor", () => {
    assert.equal(presentTranslator("en")("rivalAhead", { name: "A", rating: "5.0", count: 1 }), "A: 5.0 ★, 1 review. You already have more reviews.");
    assert.equal(presentTranslator("pt-BR")("rivalAhead", { name: "A", rating: "5,0", count: 1 }), "A: 5,0 ★, 1 avaliação. Você já tem mais avaliações.");
    assert.equal(presentTranslator("es")("rivalPass", { name: "A", rating: "4,5", count: 13116, n: 2 }), "A: 4,5 ★, 13.116 reseñas. Faltan 2 reseñas para pasarlo.");
  });
});
