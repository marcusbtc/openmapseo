import assert from "node:assert/strict";
import { it } from "node:test";

import { reviewAnchor } from "./review-anchor";

it("gives a review one address on the list and in the approval queue", () => {
  assert.equal(reviewAnchor("accounts/1/locations/2/reviews/AbFv-Oq_9"), "review-AbFv-Oq_9");
  assert.equal(reviewAnchor("plain"), "review-plain");
});
