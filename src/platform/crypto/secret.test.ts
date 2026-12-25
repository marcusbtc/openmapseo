import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it, type TestContext } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const SHORT = "fifteen-letters";
const LONG = "sixteen-letters!";
const root = process.cwd();
const install = mkdtempSync(path.join(tmpdir(), "secret-"));
process.chdir(install);
after(() => {
  process.chdir(root);
  rmSync(install, { recursive: true, force: true });
});

const { register } = await import("@/instrumentation");

let starts = 0;

async function keyAfterStart(appSecret: string): Promise<string> {
  process.env.APP_SECRET = appSecret;
  starts += 1;
  const { systemSecret } = (await import(`./secret.ts?start=${starts}`)) as typeof import("./secret");
  return systemSecret().toString("hex");
}

async function warningsAtStart(t: TestContext, appSecret: string): Promise<string[]> {
  process.env.APP_SECRET = appSecret;
  process.env.NEXT_RUNTIME = "nodejs";
  const warn = t.mock.method(console, "warn", () => undefined);
  await register();
  return warn.mock.calls.map((call) => String(call.arguments[0]));
}

describe("the secret of an install", () => {
  it("warns at start when APP_SECRET is too short to be used, and never writes its value", async (t) => {
    const warnings = await warningsAtStart(t, SHORT);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /APP_SECRET/);
    assert.match(warnings[0]!, /dados\/\.segredo/);
    assert.ok(!warnings[0]!.includes(SHORT));
  });

  it("starts without a warning when APP_SECRET is empty or long enough", async (t) => {
    assert.deepEqual(await warningsAtStart(t, ""), []);
    assert.deepEqual(await warningsAtStart(t, LONG), []);
  });

  it("keeps the key of the install when APP_SECRET is too short, and when it gets the content of the file as the warning says", async () => {
    const key = await keyAfterStart("");
    assert.equal(await keyAfterStart(SHORT), key);
    assert.equal(await keyAfterStart(readFileSync(path.join(install, "dados", ".segredo"), "utf8")), key);
    assert.notEqual(await keyAfterStart(LONG), key);
  });
});
