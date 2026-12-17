import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { reviewLocation, seedRows } from "./inbox-seed";
import type { Review } from "./machine";

const CENTRO = "accounts/7/locations/centro";

function review(id: string, fase: Review["fase"], extra: Partial<Review> = {}): Review {
  return { id: `${CENTRO}/reviews/${id}`, autor: "Ana", estrelas: 5, texto: "Great bread", criadaEm: "2027-01-05T10:00:00.000Z", respostaGoogle: null, sinal: "visto", fase, ...extra };
}

describe("copying the business-in-use reviews into the all-profiles list", () => {
  it("reads the location from a Google review name and nothing else", () => {
    assert.equal(reviewLocation(`${CENTRO}/reviews/r1`), CENTRO);
    assert.equal(reviewLocation("sample-1"), null);
    assert.equal(reviewLocation(`${CENTRO}/reviews/r1/reply`), null);
  });

  it("keeps the draft phase, and only reviews of linked locations with a valid date", () => {
    const rows = seedRows(
      [
        review("none", { tipo: "sem_rascunho" }),
        review("waiting", { tipo: "aguardando", texto: "Thanks, Ana", creditos: 1, origem: "nossa" }),
        review("approved", { tipo: "aprovada", texto: "Thanks!", creditos: 0, origem: "nossa" }),
        review("delivered", { tipo: "entregue", texto: "Thanks via link", creditos: 1, origem: "nossa", link: "https://wa.me/1" }),
        review("published", { tipo: "publicada", texto: "Thank you", creditos: 1, origem: "nossa", em: "2027-01-06T10:00:00.000Z" }),
        review("bad-date", { tipo: "sem_rascunho" }, { criadaEm: "not a date" }),
        { ...review("other", { tipo: "sem_rascunho" }), id: "accounts/7/locations/other/reviews/x" },
        { ...review("sample", { tipo: "sem_rascunho" }), id: "sample-review" },
      ],
      new Set([CENTRO]),
    );
    assert.deepEqual(
      rows.map((row) => [row.reviewName.split("/").at(-1), row.state, row.draft, row.draftCredits]),
      [
        ["none", "none", null, 0],
        ["waiting", "awaiting", "Thanks, Ana", 1],
        ["approved", "approved", "Thanks!", 0],
        ["delivered", "awaiting", "Thanks via link", 1],
        ["published", "published", "Thank you", 1],
      ],
    );
    const published = rows.find((row) => row.state === "published")!;
    assert.equal(published.googleReply, "Thank you");
    assert.equal(published.publishedAt?.toISOString(), "2027-01-06T10:00:00.000Z");
    assert.ok(rows.every((row) => row.location === CENTRO));
  });
});
