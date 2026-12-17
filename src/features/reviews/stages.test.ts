import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { Review, State } from "./machine";
import { changedPhases, mergedReview, mergeStages, withoutDrafts, type StoredStage } from "./stages";

const base: Review = { id: "accounts/1/locations/2/reviews/3", autor: "Ann", estrelas: 5, texto: "Great", criadaEm: "2027-01-01T10:00:00Z", respostaGoogle: null, sinal: "visto", fase: { tipo: "sem_rascunho" } };
const row = (fields: Partial<StoredStage>): StoredStage => ({ reviewName: base.id, state: "none", draft: null, draftCredits: 0, googleReply: null, publishedAt: null, ...fields });

describe("merging the stored stage into the main list", () => {
  it("takes the stored stage when it is further along", () => {
    assert.deepEqual(mergedReview(base, row({ state: "awaiting", draft: "Thanks", draftCredits: 1 })).fase, { tipo: "aguardando", texto: "Thanks", creditos: 1, origem: "nossa" });
    assert.deepEqual(mergedReview(base, row({ state: "failed", draft: "Thanks" })).fase.tipo, "aprovada");
    const published = mergedReview(base, row({ state: "published", draft: "Thanks", googleReply: "Thanks!", publishedAt: new Date("2027-01-02T00:00:00Z") }));
    assert.deepEqual(published.fase, { tipo: "publicada", texto: "Thanks!", creditos: 0, origem: "nossa", em: "2027-01-02T00:00:00.000Z" });
    assert.equal(published.respostaGoogle, "Thanks!");
  });

  it("keeps the main-list stage when it is further along or the row is in flight", () => {
    const delivered: Review = { ...base, fase: { tipo: "entregue", texto: "Thanks", creditos: 1, origem: "nossa", link: "https://wa.me/1" } };
    assert.equal(mergedReview(delivered, row({ state: "awaiting", draft: "Thanks" })), delivered);
    const waiting: Review = { ...base, fase: { tipo: "aguardando", texto: "Mine", creditos: 0, origem: "nossa" } };
    assert.equal(mergedReview(waiting, row({ state: "drafting" })), waiting);
    assert.equal(mergedReview(waiting, row({ state: "none" })), waiting);
    assert.equal(mergedReview(waiting, undefined), waiting);
  });

  it("takes the stored text at the same stage", () => {
    const waiting: Review = { ...base, fase: { tipo: "aguardando", texto: "Mine", creditos: 0, origem: "nossa" } };
    assert.deepEqual(mergedReview(waiting, row({ state: "awaiting", draft: "Edited" })).fase, { tipo: "aguardando", texto: "Edited", creditos: 0, origem: "nossa" });
  });

  it("lists only reviews whose phase changed and drops drafts by name", () => {
    const before: State = { avaliacoes: [base, { ...base, id: "other" }], creditos: 0 };
    const after: State = mergeStages(before, [row({ state: "awaiting", draft: "Thanks" })]);
    assert.deepEqual(changedPhases(before, after).map((item) => item.id), [base.id]);
    const dropped = withoutDrafts(after, new Set([base.id]));
    assert.equal(dropped.changed, 1);
    assert.equal(dropped.state.avaliacoes[0]!.fase.tipo, "sem_rascunho");
  });
});
