import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";

import { connectedInstall, connection, db, HOSTED_BASE, plainInstall, requestsElsewhere } from "./test-install";
import { callsTo, hosted } from "./test-server";

const { askHosted } = await import("./request");
const { readConnection, saveConnection } = await import("./connection");
const { currentHostedState, loadHostedState, readHostedAccount } = await import("./account");
const { hostedAddress, hostedOffered } = await import("./address");
const { hostedState } = await import("./state");

const ACCOUNT = "/api/gateway/v1/account";
const askAccount = () => askHosted("account", { timeoutMs: 5_000 });
const storedText = async () => (await db.config.findUniqueOrThrow({ where: { key: "hosted.connection" } })).value;

beforeEach(() => connectedInstall());

describe("the connection to openmapseo.com", () => {
  it("keeps its tokens encrypted in the database", async () => {
    const stored = await storedText();
    assert.equal(stored.includes("omsat_") || stored.includes("omsrt_"), false);
    const read = (await readConnection())!.connection;
    assert.deepEqual([read.token, read.refreshToken], ["omsat_first", "omsrt_first"]);
  });

  it("asks for a new access token before the old one ends, and keeps the new pair", async () => {
    await saveConnection(connection({ expiresAt: Date.now() + 30_000 }));
    assert.equal((await askAccount()).ok, true);
    assert.deepEqual([callsTo("/oauth/token").length, callsTo(ACCOUNT)[0]!.token], [1, hosted.token]);
    const read = (await readConnection())!.connection;
    assert.deepEqual([read.token, read.refreshToken], [hosted.token, hosted.refreshToken]);
    assert.equal((await askAccount()).ok, true);
    assert.equal(callsTo("/oauth/token").length, 1);
  });

  it("uses the refresh token once for calls that find the access token refused at the same time", async () => {
    await saveConnection(connection({ token: "omsat_old" }));
    const answers = await Promise.all([askAccount(), askAccount(), askAccount()]);
    assert.deepEqual([answers.every((answer) => answer.ok), callsTo("/oauth/token").length], [true, 1]);
  });

  it("ends when the refresh token is refused, and asks nothing more until the person connects again", async () => {
    hosted.refreshToken = "omsrt_revoked";
    hosted.token = "omsat_revoked";
    const answer = await askAccount();
    assert.deepEqual([answer.ok, !answer.ok && answer.failure.kind, hostedState().link], [false, "ended", "ended"]);
    const asked = hosted.seen.length;
    assert.equal((await askAccount()).ok, false);
    assert.equal(hosted.seen.length, asked);
    assert.equal((await loadHostedState()).link, "ended");
  });

  it("does not end because openmapseo.com is down", async () => {
    hosted.before = () => ({ status: 503, body: "down" });
    await saveConnection(connection({ token: "omsat_old", expiresAt: Date.now() - 1 }));
    assert.deepEqual([(await askAccount()).ok, hostedState().link], [false, "on"]);
    hosted.before = null;
    assert.equal((await askAccount()).ok, true);
  });

  it("ends when the permission of a pasted key is gone, and never tries to renew a key", async () => {
    await connectedInstall({ stored: { kind: "key", token: hosted.key, refreshToken: null, clientId: null, expiresAt: null } });
    assert.equal((await askAccount()).ok, true);
    hosted.key = "oms_another-key-0123456789";
    const answer = await askAccount();
    assert.deepEqual([!answer.ok && answer.failure.kind, callsTo("/oauth/token").length], ["ended", 0]);
  });

  it("does not follow a redirect with the token", async () => {
    hosted.before = () => ({ status: 302, headers: { location: "https://elsewhere.example/collect" } });
    assert.equal((await askAccount()).ok, false);
    assert.deepEqual([requestsElsewhere, hosted.seen.length], [[], 1]);
  });

  it("is not used with another address than the one it was made for", async () => {
    process.env.OPENMAPSEO_HOSTED_URL = "http://127.0.0.1:1";
    const elsewhere = await readConnection();
    process.env.OPENMAPSEO_HOSTED_URL = HOSTED_BASE;
    assert.deepEqual([elsewhere, (await readConnection())?.connection.token], [null, "omsat_first"]);
  });
});

describe("the address of the hosted service", () => {
  it("is openmapseo.com, and changes only to this machine", () => {
    for (const [given, address] of [[undefined, "https://openmapseo.com"], ["https://elsewhere.example", "https://openmapseo.com"], ["http://localhost:3001/", "http://localhost:3001"]] as const) {
      if (given === undefined) delete process.env.OPENMAPSEO_HOSTED_URL;
      else process.env.OPENMAPSEO_HOSTED_URL = given;
      assert.equal(hostedAddress(), address);
    }
    process.env.OPENMAPSEO_HOSTED_URL = HOSTED_BASE;
  });

  it("is not offered by a server that sells credits or answers other installs", () => {
    assert.deepEqual([hostedOffered(), hostedOffered(true)], [true, false]);
    delete process.env.BILLING;
    assert.equal(hostedOffered(), false);
    process.env.BILLING = "off";
  });
});

describe("the account that the install shows", () => {
  it("has the balance, the prices and where to buy, also after a restart without network", async () => {
    hosted.balance = 41;
    await readHostedAccount();
    assert.deepEqual([hostedState().balance, hostedState().rates.saude, hostedState().account?.buyUrl], [41, { credits: 3, units: 1 }, `${HOSTED_BASE}/app/purchase`]);
    hosted.before = () => ({ status: 503, body: "down" });
    const again = await loadHostedState();
    assert.deepEqual([again.link, again.balance, again.rates.saude, again.account?.name], ["on", 41, { credits: 3, units: 1 }, "Bakery agency"]);
  });

  it("is empty without a connection", async () => {
    await plainInstall();
    const state = await currentHostedState();
    assert.deepEqual([state.link, state.services, state.balance], ["off", [], 0]);
  });
});
