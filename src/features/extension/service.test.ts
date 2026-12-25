import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import type { ExtensionListing } from "./profile";
import { issuePairing, execute, type Deps, type Store, type Entry } from "./service";
import { seedPair } from "./token";

function memory(): Store & { data: Map<string, Entry> } {
  const data = new Map<string, Entry>();
  return {
    data,
    async read(jti) {
      return data.get(jti) ?? null;
    },
    async write(jti, entry) {
      data.set(jti, entry);
    },
  };
}

describe("paired account", () => {
  it("returns the name and the balance, and revoking drops the token", async () => {
    const { privateKey, publicKey } = seedPair(randomBytes(32));
    const store = memory();
    const now = 1_700_000_000_000;
    const issued = await issuePairing("account-1", { now, privateKey, store, jti: "test-token-1" });
    const deps = {
      now,
      publicKey,
      store,
      account: async () => ({ name: "Pet Shop do Lago", balance: 350 }),
      secondsToWait: () => null,
      profile: async (): Promise<ExtensionListing> => {
        throw new Error("should not query");
      },
      annotate: async () => {},
      saveLeads: async () => {
        throw new Error("should not save");
      },
    };
    const account = await execute("GET", "account", issued.token, null, deps);
    assert.equal(account.status, 200);
    assert.deepEqual(account.body, { ok: true, name: "Pet Shop do Lago", credits: 350 });
    const revoked = await execute("POST", "revoke", issued.token, {}, deps);
    assert.equal(revoked.status, 200);
    const again = await execute("GET", "account", issued.token, null, deps);
    assert.equal(again.status, 401);
    assert.equal(again.body.ok, false);
  });
});

describe("Maps list sent to Leads", () => {
  const item = { name: "Odonto Oriente", rating: 5, reviewCount: 199, category: "Dentista", address: "Av. T-63, 1", phone: "", website: "", mapsLink: "", cid: "48047445637603071", placeId: null };

  async function setup() {
    const { privateKey, publicKey } = seedPair(randomBytes(32));
    const store = memory();
    const now = 1_700_000_000_000;
    const issued = await issuePairing("account-7", { now, privateKey, store, jti: "test-token-7" });
    const saved: Array<{ accountId: string; search: string; ids: string[]; key: string }> = [];
    const deps = {
      now,
      publicKey,
      store,
      account: async () => ({ name: "Pet Shop do Lago", balance: 0 }),
      secondsToWait: () => null,
      profile: async (): Promise<ExtensionListing> => {
        throw new Error("should not query");
      },
      annotate: async () => {},
      saveLeads: async (accountId: string, list: { search: string; key: string; items: Array<{ id: string }> }) => {
        saved.push({ accountId, search: list.search, key: list.key, ids: list.items.map((b) => b.id) });
        return { id: "list-1", repeated: saved.length > 1 };
      },
    };
    return { token: issued.token, deps, saved };
  }

  it("stores the list for the paired account, free, and answers where to open it", async () => {
    const { token, deps, saved } = await setup();
    const answer = await execute("POST", "leads", token, { search: "dentista goiania", items: [item, item] }, deps);
    assert.equal(answer.status, 200);
    assert.deepEqual(answer.body, { ok: true, listId: "list-1", url: "/app/leads?list=list-1", saved: 1, duplicates: 1, repeated: false });
    assert.equal(saved.length, 1);
    assert.equal(saved[0]!.accountId, "account-7");
    assert.equal(saved[0]!.search, "dentista goiania");
    assert.deepEqual(saved[0]!.ids, ["cid:48047445637603071"]);
  });

  it("refuses a bad body and a missing pairing", async () => {
    const { token, deps, saved } = await setup();
    const bad = await execute("POST", "leads", token, { search: "x", items: [{ ...item, html: "<div>" }] }, deps);
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body, { ok: false, code: "body" });
    const anonymous = await execute("POST", "leads", null, { search: "x", items: [item] }, deps);
    assert.equal(anonymous.status, 401);
    const wrongMethod = await execute("GET", "leads", token, null, deps);
    assert.equal(wrongMethod.status, 404);
    assert.equal(saved.length, 0);
  });
});

const NOW = 1_700_000_000_000;

async function pairedBrowser(answers: Partial<Deps> = {}) {
  const { privateKey, publicKey } = seedPair(randomBytes(32));
  const store = memory();
  const { token } = await issuePairing("account-1", { now: NOW, privateKey, store, jti: "test-token-1" });
  const refused = (work: string) => async () => {
    throw new Error(`should not ${work}`);
  };
  const deps: Deps = {
    now: NOW,
    publicKey,
    store,
    account: async () => ({ name: "Pet Shop do Lago", balance: 350 }),
    secondsToWait: () => null,
    profile: refused("query"),
    annotate: refused("annotate"),
    saveLeads: refused("save"),
    ...answers,
  };
  return { token, store, deps };
}

describe("hourly limits", () => {
  const item = { name: "Odonto Oriente", rating: 5, reviewCount: 199, category: "Dentista", address: "Av. T-63, 1", phone: "", website: "", mapsLink: "", cid: "48047445637603071", placeId: null };
  const BODIES = {
    profile: { cid: "99887766" },
    leads: { search: "dentista", items: [item] },
    report: { url: "https://www.google.com/maps", selector: "h1", message: "no button", version: "0.3.0" },
  };

  it("over the limit, answers 429 with the seconds to wait and does no work", async () => {
    const counted: string[] = [];
    const { token, deps } = await pairedBrowser({
      secondsToWait: (action, accountId) => {
        counted.push(`${action}:${accountId}`);
        return 1800;
      },
    });
    for (const [action, body] of Object.entries(BODIES)) {
      assert.deepEqual(await execute("POST", action, token, body, deps), { status: 429, body: { ok: false, code: "rate_limited" }, retryAfter: 1800 }, action);
      assert.equal((await execute("POST", action, token, { html: "<div>" }, deps)).status, 400, action);
    }
    assert.deepEqual(counted, ["profile:account-1", "leads:account-1", "report:account-1"]);
    assert.equal((await execute("GET", "account", token, null, deps)).status, 200);
  });
});
