import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { afterEach, before, describe, it } from "node:test";

import { depthPrices } from "@/features/pre-analysis/price";

import { SERVER } from "../../../extension/lib/config.mjs";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { buttonPrices, fromExtension, startFromExtension } = await import("./start");
const { ticketKey } = await import("./ticket");

const NOW = 1_800_000_000_000;
const PLACE = "cid:43598336603127540";
const billing = process.env.BILLING;

const addressOf = (openUrl: string) => Object.fromEntries(new URL(openUrl, "https://app.example").searchParams);

async function started(accountId = "account-1", place = PLACE) {
  const answer = await startFromExtension(accountId, { place, depth: "full", credits: depthPrices().completa }, NOW);
  assert.ok(answer.ok);
  assert.match(answer.openUrl, /^\/app\/pre-analysis\?/);
  return addressOf(answer.openUrl);
}

describe("an analysis that starts in the extension", () => {
  before(() => {
    process.env.APP_SECRET ??= "a-secret-only-for-this-test";
    delete process.env.BILLING;
  });

  afterEach(() => {
    if (billing === undefined) delete process.env.BILLING;
    else process.env.BILLING = billing;
  });

  it("opens the business with a ticket that starts it for this account", async () => {
    const address = await started();
    assert.equal(address.placeId, PLACE);
    assert.equal(address.depth, "full");
    const key = await ticketKey("account-1", address, NOW + 1_000);
    assert.match(key ?? "", /^[A-Za-z0-9_-]{8,80}$/);
    assert.equal(await ticketKey("account-1", address, NOW + 2_000), key);
    assert.notEqual(await ticketKey("account-1", await started(), NOW), key);
    assert.equal((await started("account-1", "ChIJpetshopdolago")).placeId, "ChIJpetshopdolago");
  });

  it("a ticket is worth nothing for another account, business or depth, after two minutes, or changed", async () => {
    const address = await started();
    assert.equal(await ticketKey("account-2", address, NOW), null);
    assert.equal(await ticketKey("account-1", { ...address, placeId: "cid:43598336603127541" }, NOW), null);
    assert.equal(await ticketKey("account-1", { ...address, depth: "quick" }, NOW), null);
    assert.equal(await ticketKey("account-1", address, NOW + 120_001), null);
    const [expires, key, signature] = address.start.split(".");
    for (const start of ["", "x", `${Number(expires) + 60_000}.${key}.${signature}`, `${expires}.${key}x.${signature}`, `${expires}.${key}`, `${address.start}.x`, [address.start]]) {
      assert.equal(await ticketKey("account-1", { ...address, start }, NOW), null, String(start));
    }
    assert.equal(await ticketKey("account-1", { placeId: PLACE, depth: "full" }, NOW), null);
  });

  it("gives no ticket when the button showed another price", async () => {
    const prices = depthPrices();
    for (const credits of [prices.rapida, prices.completa + 1, null]) {
      assert.deepEqual(await startFromExtension("account-1", { place: PLACE, depth: "full", credits }, NOW), { ok: false, code: "price" });
    }
  });

  it("refuses a body that is not a place and a depth", async () => {
    const good = { place: PLACE, depth: "quick", credits: 2 };
    for (const body of [null, "x", {}, { ...good, place: "https://evil.example" }, { ...good, place: "cid:1" }, { ...good, depth: "all" }, { ...good, html: "<div>" }]) {
      assert.deepEqual(await startFromExtension("account-1", body, NOW), { ok: false, code: "body" });
    }
  });

  it("the packaged prices are the app's, and a server that sells nothing has none", async () => {
    assert.deepEqual({ quick: SERVER.quick, full: SERVER.full }, buttonPrices());
    process.env.BILLING = "off";
    assert.deepEqual(buttonPrices(), { quick: null, full: null });
    assert.equal((await startFromExtension("account-1", { place: PLACE, depth: "quick", credits: null }, NOW)).ok, true);
  });

  it("only an extension may ask, and the route checks who asks before it signs", () => {
    assert.equal(fromExtension(`chrome-extension://${"a".repeat(32)}`), true);
    for (const origin of [null, "", "null", "https://evil.example", "https://openmapseo.com", `https://chrome-extension://${"a".repeat(32)}`]) assert.equal(fromExtension(origin), false, String(origin));
    const route = readFileSync(new URL("../../app/api/extension/start/route.ts", import.meta.url), "utf8");
    const steps = ["fromExtension(", "await sessionUser()", "extensionOpen({ admin, paid })", "await startFromExtension("].map((step) => route.indexOf(step, route.indexOf("export async function POST")));
    assert.ok(steps.every((at, i) => at > 0 && (i === 0 || at > steps[i - 1])), String(steps));
    assert.doesNotMatch(route, /Access-Control/);
  });
});
