import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isAccountScope, scopesOf } from "./scopes";

describe("account key scopes", () => {
  it("drops unknown scopes, repeats and non-array values", () => {
    assert.deepEqual(scopesOf({ scopes: ["read", "read"] }), ["read"]);
    assert.deepEqual(scopesOf({ scopes: ["admin", 3, null] }), []);
    assert.deepEqual(scopesOf({ scopes: ["write", "read"] }), ["write", "read"]);
    assert.deepEqual(scopesOf({ scopes: "read" }), []);
  });

  it("accepts only current scope names from the form", () => {
    assert.equal(isAccountScope("read"), true);
    assert.equal(isAccountScope("write"), true);
    assert.equal(isAccountScope("run"), true);
    assert.equal(isAccountScope("billing"), true);
    assert.equal(isAccountScope("leitura"), false);
  });
});
