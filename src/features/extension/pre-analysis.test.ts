import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PENDING_INCREASES } from "@/features/gbp/prices";

import { summarizePreAnalysis } from "./pre-analysis";

describe("extension pre-analysis", () => {
  it("charges the current price and marks the sample reading", () => {
    const quick = summarizePreAnalysis({ placeId: "ChIJpetshopdolago", depth: "quick", hidePending: false });
    const full = summarizePreAnalysis({ placeId: "ChIJpetshopdolago", depth: "full", hidePending: false });
    assert.equal(quick.ok, true);
    assert.equal(full.ok, true);
    if (!quick.ok || !full.ok) return;
    assert.equal(quick.price, 2);
    assert.equal(full.price, 5);
    assert.equal(quick.charged, 0);
    assert.equal(full.charged, 0);
    assert.equal(quick.sample, true);
    assert.equal(quick.view.posts, null);
    assert.equal(full.view.name, "Pet Shop do Lago");
    assert.match(full.view.notice ?? "", /Sample reading/);
    const increase = PENDING_INCREASES.find((row) => row.item === "preAnaliseCompleta");
    assert.equal(increase?.proposto, 6);
    assert.notEqual(full.price, increase?.proposto);
    assert.equal(summarizePreAnalysis({ placeId: "ChIJpetshopdolago", html: "<div></div>" }).ok, false);
    assert.equal(summarizePreAnalysis({ placeId: "ChIJpetshopdolago", depth: "completa", hidePending: false }).ok, false);
  });

  it("another Place ID does not invent data: it sends the person to the app, where the real reading is charged", () => {
    const r = summarizePreAnalysis({ placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", depth: "full", hidePending: false });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.sample, false);
    assert.equal(r.charged, 0);
    assert.equal(r.price, 5);
    assert.equal(r.view.posts, null);
    assert.doesNotMatch(JSON.stringify(r.view), /Pet Shop do Lago/);
    assert.equal(r.openUrl, "/app/pre-analysis?placeId=ChIJN1t_tDeuEmsRUsoyG83frY4&depth=full");
  });
});
