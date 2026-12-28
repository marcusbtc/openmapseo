import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { fetchedCount, fetchedDestination } from "./fetch-result";

const page = readFileSync(new URL("../../../app/app/reviews/page.tsx", import.meta.url), "utf8");

describe("Fetch reviews feedback", () => {
  it("comes back with how many reviews were fetched, replacing an older count", () => {
    assert.equal(fetchedDestination("/app/reviews", 66), "/app/reviews?fetched=66");
    assert.equal(fetchedDestination("/app/reviews?e=5&fetched=3", 66), "/app/reviews?e=5&fetched=66");
    assert.equal(fetchedCount({ fetched: "66" }), 66);
    assert.equal(fetchedCount({ fetched: "-1" }), null);
    assert.equal(fetchedCount({}), null);
  });

  it("the profile reviews screen uses the busy button and shows the result in a status message", () => {
    assert.match(page, /<PendingButton className=\{fetchLook\} pendingLabel=\{t\("fetching"\)\}>\s*\{t\("fetchGoogle"\)\}/);
    assert.match(page, /role="status"[^>]*>\s*\{t\("fetchDone", \{ n: fetched \}\)\}/);
  });
});
