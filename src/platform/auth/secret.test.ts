import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it, type TestContext } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const SHORT = "s".repeat(31);
const LONG = "l".repeat(32);
process.env.APP_SECRET = "a".repeat(40);
process.env.NEXT_RUNTIME = "nodejs";

const { register } = await import("@/instrumentation");
const { authSecret } = await import("./secret");

async function warningsAtStart(t: TestContext, secret: string): Promise<string[]> {
  process.env.BETTER_AUTH_SECRET = secret;
  const warn = t.mock.method(console, "warn", () => undefined);
  await register();
  return warn.mock.calls.map((call) => String(call.arguments[0]));
}

function secretWith(configured: string): string {
  process.env.BETTER_AUTH_SECRET = configured;
  return authSecret();
}

describe("the secret of the sign-in sessions", () => {
  it("warns at start when BETTER_AUTH_SECRET is too short to be used, and never writes its value", async (t) => {
    const warnings = await warningsAtStart(t, ` ${SHORT} `);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /BETTER_AUTH_SECRET .*32 .*APP_SECRET/);
    assert.ok(!warnings[0]!.includes(SHORT));
  });

  it("starts without a warning when BETTER_AUTH_SECRET is empty or long enough", async (t) => {
    assert.deepEqual(await warningsAtStart(t, ""), []);
    assert.deepEqual(await warningsAtStart(t, LONG), []);
  });

  it("comes from APP_SECRET when BETTER_AUTH_SECRET is empty or too short", () => {
    assert.equal(secretWith(LONG), LONG);
    const derived = secretWith("");
    assert.match(derived, /^[0-9a-f]{64}$/);
    assert.equal(secretWith(SHORT), derived);
  });
});
