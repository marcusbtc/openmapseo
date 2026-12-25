import { allowOnly, callsTo, hosted, resetHosted, startHostedServer } from "@/platform/hosted/test-server";
import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import { hostedState } from "@/platform/hosted/state";

const { refreshed } = await import("@/features/businesses/action-test/cache-stub");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { chargedWork } = await import("@/features/gbp/charged-work");
const { creditCharge } = await import("@/features/gbp/credit-charge");
const { saveIntegrationAction } = await import("@/features/settings/integration-actions");
const { ownTextAi, textAi } = await import("@/platform/ai/saved");
const { db } = await import("@/platform/db/db");
const { loadHostedState } = await import("@/platform/hosted/account");
const { chooseHostedServicesAction, connectHostedKeyAction, disconnectHostedAction } = await import("./actions");

const ADMIN = { id: "owner", nome: "Ada", email: "owner@example.com", accountId: "account" };
const MEMBER = { ...ADMIN, id: "member", email: "bia@example.com" };
const server = await startHostedServer();

function form(...fields: Array<[string, string]>): FormData {
  const data = new FormData();
  for (const [name, value] of fields) data.append(name, value);
  return data;
}

const pasted = (key = hosted.key) => connectHostedKeyAction(null, form(["key", key]));
const chosen = (...services: string[]) => chooseHostedServicesAction(null, form(...services.map((service): [string, string] => ["service", service])));

before(() => {
  process.env.OPENMAPSEO_ADMINS = ADMIN.email;
  process.env.BILLING = "off";
});

beforeEach(async () => {
  allowOnly(server.base);
  resetHosted();
  signInAs(ADMIN);
  await db.config.deleteMany();
  await loadHostedState();
});

after(async () => {
  await server.stop();
  removeTestDatabase();
});

describe("the forms of the openmapseo.com account", () => {
  it("connect it with a pasted key, choose its services and disconnect it", async () => {
    assert.deepEqual(await pasted(), { ok: true, message: "openmapseo.com connected: Bakery agency." });
    assert.deepEqual([hostedState().link, hostedState().services], ["on", ["data", "text", "image"]]);
    assert.deepEqual(await chosen("text", "everything"), { ok: true, message: "Saved." });
    assert.deepEqual(hostedState().services, ["text"]);
    await disconnectHostedAction();
    assert.equal(hostedState().link, "off");
  });

  it("say what is wrong with a key, and save nothing", async () => {
    assert.match((await pasted("oms_a-key-that-does-not-exist"))!.message, /refused this key/);
    hosted.before = () => ({ status: 403, body: { error: { code: "missing_scope", message: "Fake." } } });
    assert.match((await pasted())!.message, /cannot spend credits for an install/);
    assert.equal(hostedState().link, "off");
  });

  it("belong to the administrator of the install", async () => {
    await pasted();
    hosted.seen = [];
    signInAs(MEMBER);
    assert.deepEqual([(await pasted())!.ok, (await chosen())!.ok], [false, false]);
    await disconnectHostedAction();
    assert.deepEqual([hostedState().link, hostedState().services, callsTo("/oauth/revoke").length], ["on", ["data", "text", "image"], 0]);
  });
});

describe("an own AI key saved while openmapseo.com runs the AI", () => {
  const save = async (provider: string) => {
    const answers: Record<string, unknown> = {
      "api.openai.com": { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: "ready" }] }], usage: { input_tokens: 1, output_tokens: 1 } },
      "generativelanguage.googleapis.com": { candidates: [{ content: { parts: [{ text: "ready" }] }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } },
    };
    globalThis.fetch = async (input) => Response.json(answers[new URL(String(input)).host]);
    const result = await saveIntegrationAction("ai", provider, null, form(["apiKey", "own-key-0123456789"]));
    allowOnly(server.base);
    return result;
  };

  it("writes the texts from then on, and leaves the other services where they are", async () => {
    await pasted();
    assert.deepEqual(await textAi(), { provider: "openmapseo" });
    assert.equal((await save("openai"))?.ok, true);
    assert.deepEqual([hostedState().services, (await textAi())?.provider], [["data", "image"], "openai"]);
  });

  it("also makes the images when it is a Gemini key", async () => {
    await pasted();
    assert.equal((await save("gemini"))?.ok, true);
    assert.deepEqual([hostedState().services, (await textAi())?.provider], [["data"], "gemini"]);
  });

  it("changes nothing when the provider refuses it", async () => {
    await pasted();
    globalThis.fetch = async () => Response.json({ error: { message: "bad key" } }, { status: 401 });
    assert.equal((await saveIntegrationAction("ai", "openai", null, form(["apiKey", "wrong"])))?.ok, false);
    assert.deepEqual([hostedState().services, await ownTextAi()], [["data", "text", "image"], null]);
  });
});

describe("the screen of the person who clicked", () => {
  let serial = 0;
  const readHealth = () => chargedWork(creditCharge({ accountId: ADMIN.accountId, item: "saude", reference: `saude:profile:key-${(serial += 1)}`, source: "real" }), (refusal) => refusal, async () => ({ ok: true }));
  const redrawsOf = async (work: () => Promise<unknown>) => {
    const before = refreshed.times;
    await work();
    return refreshed.times - before;
  };

  it("is drawn again with the balance that openmapseo.com answered when it is short", async () => {
    await pasted();
    hosted.balance = 2;
    assert.equal(await redrawsOf(async () => assert.deepEqual(await readHealth(), { ok: false, code: "balance", balance: 2 })), 1);
    assert.equal(hostedState().balance, 2);
  });

  it("is drawn again with the notice of a read that did not run", async () => {
    await pasted();
    hosted.before = () => ({ status: 503, body: "down" });
    assert.equal(await redrawsOf(readHealth), 1);
    assert.equal(hostedState().problem?.kind, "down");
  });
});
