import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { CHECKOUT_ACTIONS, PORTAL_ACTIONS, PURCHASE_ACTIONS } = await import("./tools/purchase-tools");
const { MCP_INSTRUCTIONS, NEW_PERSON_STEPS } = await import("@/features/mcp-auth/instructions");

describe("the tools of an app that sells nothing", () => {
  it("gives an agent no tool and no step to buy", () => {
    assert.deepEqual([...PURCHASE_ACTIONS, ...CHECKOUT_ACTIONS, ...PORTAL_ACTIONS], []);
    assert.doesNotMatch(NEW_PERSON_STEPS, /\bbuy\b/i);
    assert.doesNotMatch(MCP_INSTRUCTIONS, /\bbuy\b|checkout|credit pack/i);
  });
});
