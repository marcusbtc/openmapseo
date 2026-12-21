import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { signedInHint } from "./session-cookie";

const jar = (...names: string[]) => (name: string) => names.includes(name);

describe("signed-in hint cookie", () => {
  it("is set when a session cookie arrives without the hint", () => {
    assert.equal(signedInHint(jar("openmapseo.session_token"), undefined), "set");
    assert.equal(signedInHint(jar("__Secure-openmapseo.session_token"), undefined), "set");
  });

  it("stays when both are there", () => {
    assert.equal(signedInHint(jar("openmapseo.session_token"), "1"), "keep");
  });

  it("is cleared once the session cookie is gone", () => {
    assert.equal(signedInHint(jar(), "1"), "clear");
  });

  it("does nothing for a visitor who never signed in", () => {
    assert.equal(signedInHint(jar("openmapseo-locale"), undefined), "keep");
  });
});
