import assert from "node:assert/strict";
import { describe, it } from "node:test";

import * as fc from "fast-check";

import type { PublicProfile } from "./health";
import { compareReadings, storedReading } from "./history-model";

const text = fc.constantFrom(null, "", "Bakery", "We bake sourdough bread every morning. ".repeat(20));
const names = fc.uniqueArray(fc.constantFrom("Bread", "Cake", "Coffee", "Delivery", "Parking", "Terrace"));

const profile: fc.Arbitrary<PublicProfile> = fc.record({
  placeId: fc.constant("ChIJ-bakery" as PublicProfile["placeId"]),
  name: fc.constant("Bakery"),
  claimed: fc.constantFrom(null, true, false),
  primaryCategory: text,
  additionalCategories: names,
  description: text,
  phone: text,
  site: text,
  daysWithHours: fc.nat(7),
  fullAddress: fc.boolean(),
  photoCount: fc.nat(30),
  hasCover: fc.boolean(),
  googleRating: fc.constantFrom(null, 1, 4.5, 5),
  reviewCount: fc.nat(300),
  attributes: names,
  services: names,
});

const EMPTY: PublicProfile = {
  placeId: "ChIJ-bakery" as PublicProfile["placeId"],
  name: "Bakery",
  claimed: null,
  primaryCategory: null,
  additionalCategories: [],
  description: null,
  phone: null,
  site: null,
  daysWithHours: 0,
  fullAddress: false,
  photoCount: 0,
  hasCover: false,
  googleRating: null,
  reviewCount: 0,
  attributes: [],
  services: [],
};

const readingOf = (id: string, stored: PublicProfile) => {
  const reading = storedReading({ id, readAt: new Date("2026-12-01T10:00:00Z"), score: 0, profileJson: JSON.stringify(stored) });
  assert.ok(reading.profile);
  return reading;
};

describe("two health readings compared", () => {
  it("have points gained and lost that add up to the change of the score", () =>
    fc.assert(
      fc.property(profile, profile, (before, after) => {
        const { delta, gained, lost } = compareReadings(readingOf("a", before), readingOf("b", after));
        assert.ok(gained !== null && lost !== null && gained >= 0 && lost >= 0);
        assert.equal(gained - lost, delta);
      }),
      { numRuns: 1000, examples: [[{ ...EMPTY, services: ["Bread"] }, EMPTY]] },
    ));
});
