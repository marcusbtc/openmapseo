import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { contextOf } = await import("@/platform/app-context");

const SESSION = { accountId: "acc", firstName: "", accountName: "Bright Oak Agency", admin: false };

describe("the business a screen talks about", () => {
  it("is the active profile", () => {
    const c = contextOf(SESSION, { name: "Bright Oak Dental", city: "Austin" });
    assert.equal(c.businessName, "Bright Oak Dental");
    assert.equal(c.city, "Austin");
  });

  it("is the account when no profile is active", () => {
    const c = contextOf(SESSION, null);
    assert.equal(c.businessName, "Bright Oak Agency");
    assert.equal(c.city, "");
  });

  it("is never an invented business", () => {
    const c = contextOf({ ...SESSION, accountId: null, accountName: null }, null);
    assert.equal(c.businessName, "");
    assert.equal(c.city, "");
  });
});
