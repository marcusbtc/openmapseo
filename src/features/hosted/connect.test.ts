import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { connection, db, plainInstall } from "@/platform/hosted/test-install";
import { callsTo, hosted } from "@/platform/hosted/test-server";

const { chooseServices, connectWith, connectWithKey, disconnect } = await import("./connect");
const { hostedState, usesHosted } = await import("@/platform/hosted/state");
const { dataForSeoCredentials } = await import("@/platform/dataforseo/client");
const { imageAi, textAi } = await import("@/platform/ai/saved");
const { changeReading, loadHostedState, numbersAreOld, readHostedAccount } = await import("@/platform/hosted/account");

const OWN_KEYS = ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "ANTHROPIC_API_KEY", "GEMINI_API_KEY"] as const;
const before = new Map(OWN_KEYS.map((name) => [name, process.env[name]]));

function ownKeys(...names: (typeof OWN_KEYS)[number][]): void {
  for (const name of OWN_KEYS) delete process.env[name];
  for (const name of names) process.env[name] = "own-key";
}

const providersInUse = async () => [dataForSeoCredentials(), await textAi(), await imageAi()].map((access) => (access === null ? "none" : "hosted" in access || ("provider" in access && access.provider === "openmapseo") ? "openmapseo.com" : "own key"));
const savedRows = () => db.config.count({ where: { key: { startsWith: "hosted." } } });

beforeEach(async () => {
  ownKeys();
  await plainInstall();
});

afterEach(() => {
  for (const [name, value] of before) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("connecting an account of openmapseo.com for the first time", () => {
  it("turns it on for every service when the install has no key", async () => {
    assert.deepEqual(await connectWith(connection()), { ok: true, account: "Bakery agency" });
    assert.deepEqual(await providersInUse(), ["openmapseo.com", "openmapseo.com", "openmapseo.com"]);
    assert.deepEqual([hostedState().balance, hostedState().rates.saude], [100, { credits: 3, units: 1 }]);
  });

  it("never takes the place of a key in use", async () => {
    ownKeys("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "ANTHROPIC_API_KEY");
    await connectWith(connection());
    assert.deepEqual(await providersInUse(), ["own key", "own key", "openmapseo.com"]);
    ownKeys("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "ANTHROPIC_API_KEY", "GEMINI_API_KEY");
    await plainInstall();
    await connectWith(connection());
    assert.deepEqual([await providersInUse(), hostedState().link], [["own key", "own key", "own key"], "on"]);
  });

  it("needs a server that does not sell credits itself", async () => {
    delete process.env.BILLING;
    const refused = await connectWith(connection());
    process.env.BILLING = "off";
    assert.deepEqual([refused, await savedRows()], [{ ok: false, failure: "off" }, 0]);
  });
});

describe("an account key pasted by hand", () => {
  it("connects like a sign-in", async () => {
    assert.deepEqual(await connectWithKey(` ${hosted.key} `), { ok: true, account: "Bakery agency" });
    assert.deepEqual([hostedState().link, callsTo("/api/gateway/v1/account").at(-1)!.token], ["on", hosted.key]);
  });

  it("is saved only after openmapseo.com accepts it", async () => {
    assert.deepEqual(await connectWithKey("not a key"), { ok: false, failure: "key" });
    assert.equal(hosted.seen.length, 0);
    assert.deepEqual(await connectWithKey("oms_a-key-that-does-not-exist"), { ok: false, failure: "key" });
    hosted.before = () => ({ status: 403, body: { error: { code: "missing_scope", message: "Fake." } } });
    assert.deepEqual(await connectWithKey(hosted.key), { ok: false, failure: "permission" });
    hosted.before = () => ({ status: 502, body: "down" });
    assert.deepEqual(await connectWithKey(hosted.key), { ok: false, failure: "down" });
    assert.equal(await savedRows(), 0);
  });
});

describe("the choice of each service", () => {
  it("puts one service on openmapseo.com and keeps the own keys of the others", async () => {
    ownKeys("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "ANTHROPIC_API_KEY", "GEMINI_API_KEY");
    await connectWith(connection());
    await chooseServices(["data"]);
    assert.deepEqual(await providersInUse(), ["openmapseo.com", "own key", "own key"]);
    await chooseServices([]);
    assert.deepEqual([await providersInUse(), hostedState().link], [["own key", "own key", "own key"], "on"]);
  });

  it("stays the same when the account is connected again, and ends the access before it", async () => {
    await connectWith(connection());
    await chooseServices(["text"]);
    const again = connection({ token: hosted.token, refreshToken: "omsrt_second", clientId: "client-2" });
    await connectWith(again);
    assert.deepEqual([usesHosted("data"), usesHosted("text"), usesHosted("image")], [false, true, false]);
    assert.deepEqual(callsTo("/oauth/revoke").map(({ body }) => body.token), ["omsrt_first"]);
  });

  it("is kept after a restart", async () => {
    await connectWith(connection());
    await chooseServices(["image"]);
    assert.deepEqual((await loadHostedState()).services, ["image"]);
  });
});

describe("disconnecting", () => {
  it("forgets the account, ends the access and goes back to the own keys", async () => {
    await connectWith(connection());
    ownKeys("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD");
    await disconnect();
    assert.deepEqual([await providersInUse(), hostedState().link, await savedRows()], [["own key", "none", "none"], "off", 0]);
    assert.deepEqual(callsTo("/oauth/revoke").map(({ body }) => body.token), ["omsrt_first"]);
  });

  it("works while openmapseo.com is down", async () => {
    await connectWith(connection());
    hosted.before = () => ({ status: 503, body: "down" });
    await disconnect();
    assert.deepEqual([hostedState().link, await savedRows()], ["off", 0]);
  });
});

describe("a connection that openmapseo.com ended", () => {
  it("stops its services, and does not go back to the own keys by itself", async () => {
    await connectWith(connection());
    ownKeys("DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD");
    await db.config.updateMany({ where: { key: "hosted.connection" }, data: { value: JSON.stringify({ base: connection().base, kind: "oauth", token: null, ended: true }) } });
    assert.equal((await loadHostedState()).link, "ended");
    assert.deepEqual(await providersInUse(), ["none", "none", "none"]);
    await connectWith(connection());
    assert.deepEqual([hostedState().link, await providersInUse()], ["on", ["openmapseo.com", "openmapseo.com", "openmapseo.com"]]);
  });

  it("shows fresh numbers as soon as an account is connected again", async () => {
    await connectWith(connection());
    await changeReading({ readAt: 0 });
    Object.assign(hosted, { token: "omsat_another", refreshToken: "omsrt_another" });
    await readHostedAccount();
    assert.deepEqual([hostedState().link, numbersAreOld(hostedState())], ["ended", true]);
    await connectWithKey(hosted.key);
    assert.deepEqual([hostedState().link, numbersAreOld(hostedState())], ["on", false]);
  });
});
