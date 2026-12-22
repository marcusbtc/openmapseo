import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { translator } from "@/platform/i18n/translator";

import { compareSnapshots, newReviewAlerts, reviewIdOf, type ParsedReview } from "./rules";
import { DEFAULT_PREFERENCES } from "./preferences";

const t = translator("en", "alertas");

const review = (id: string, rating: number): ParsedReview => ({ id, author: `Client ${id}`, rating, text: `Text ${id}`, date: "2027-01-10T10:00:00Z", answered: false });

describe("new review alerts from a review sync", () => {
  it("builds the same alerts the profile watcher builds for unseen reviews, so the two never alert twice", () => {
    const fresh = [review("r1", 5), review("r2", 1)];
    const fromSync = newReviewAlerts("Bakery", "p1", fresh, DEFAULT_PREFERENCES, t);
    const fromWatcher = compareSnapshots("Bakery", "p1", { listing: null, seenReviews: [], status: "ok" }, { listing: null, reviews: fresh, status: "ok" }, DEFAULT_PREFERENCES, "2027-01-10", t);
    assert.deepEqual(fromSync, fromWatcher);
    assert.deepEqual(
      fromSync.map((a) => [a.kind, a.key]),
      [
        ["avaliacao_nova", "avaliacao:p1:r1"],
        ["avaliacao_negativa", "avaliacao:p1:r2"],
      ],
    );
  });

  it("uses the negative threshold of the preferences", () => {
    const alerts = newReviewAlerts("Bakery", "p1", [review("r3", 3)], { ...DEFAULT_PREFERENCES, negativeRating: 3 }, t);
    assert.equal(alerts[0]!.kind, "avaliacao_negativa");
  });

  it("keys a stored review by its Google review id, the last part of its name", () => {
    assert.equal(reviewIdOf("accounts/1/locations/2/reviews/AbC-9_x"), "AbC-9_x");
    assert.equal(reviewIdOf("plain-id"), "plain-id");
  });
});
