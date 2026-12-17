import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { insideApp } from "./not-found-links";

describe("not found links", () => {
  it("offers the way back to the app only under /app", () => {
    assert.equal(insideApp("/app"), true);
    assert.equal(insideApp("/app/missing"), true);
    assert.equal(insideApp("/apple"), false);
    assert.equal(insideApp("/missing"), false);
    assert.equal(insideApp(null), false);
  });
});
