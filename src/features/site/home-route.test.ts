import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { homeDestination } from "./home-route";

describe("home", () => {
  it("sends to install while there is no user", () => {
    assert.equal(homeDestination({ installed: false, signedIn: false }), "/setup");
    assert.equal(homeDestination({ installed: false, signedIn: true }), "/setup");
  });

  it("shows the landing page to signed-out visitors", () => {
    assert.equal(homeDestination({ installed: true, signedIn: false }), "landing");
  });

  it("sends the signed-in user to the app", () => {
    assert.equal(homeDestination({ installed: true, signedIn: true }), "/app");
  });
});
