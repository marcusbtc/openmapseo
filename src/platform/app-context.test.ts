import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { contextOf } = await import("@/platform/app-context");

const SESSION = { accountId: "acc", firstName: "", accountName: "Bright Oak Agency", admin: false };

describe("what every screen knows without asking", () => {
  it("is the account and the admin, never a business: a screen takes its business from the address", () => {
    assert.deepEqual(contextOf(SESSION), { accountId: "acc", admin: false });
    assert.deepEqual(contextOf({ ...SESSION, accountId: null, accountName: null }), { accountId: null, admin: false });
  });
});
