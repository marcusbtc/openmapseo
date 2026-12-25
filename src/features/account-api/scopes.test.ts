import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { grantScopesOf, isAccountScope, offeredScopes, scopesOf } from "@/platform/auth/agents/account-scopes";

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

  it("offers the permission of another install only on the service that answers installs", () => {
    assert.deepEqual(offeredScopes(false), ["read", "write", "run", "billing"]);
    assert.deepEqual(offeredScopes(true), ["read", "write", "run", "billing", "install"]);
  });

  it("shows the permission of another install and never lets it open an account tool", () => {
    assert.deepEqual(grantScopesOf(["install", "read", "install", "admin", 3]), ["install", "read"]);
    assert.deepEqual(grantScopesOf("install"), []);
    assert.deepEqual(scopesOf({ scopes: ["install"] }), []);
    assert.equal(isAccountScope("install"), false);
  });
});
