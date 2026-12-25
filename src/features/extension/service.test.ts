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
    const issued = await issuePairing({ accountId: "account-1", userId: "person-1" }, { now, privateKey, store, jti: "test-token-1" });
    const deps = {
      now,
      publicKey,
      store,
      account: async () => ({ name: "Pet Shop do Lago", balance: 350 }),
      mayWrite: async () => true,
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
    const issued = await issuePairing({ accountId: "account-7", userId: "person-7" }, { now, privateKey, store, jti: "test-token-7" });
    const saved: Array<{ accountId: string; search: string; ids: string[]; key: string }> = [];
    const deps = {
      now,
      publicKey,
      store,
      account: async () => ({ name: "Pet Shop do Lago", balance: 0 }),
      mayWrite: async () => true,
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

const PERSON = { accountId: "account-1", userId: "person-1" };
const NOW = 1_700_000_000_000;

async function pairedBrowser(person: { accountId: string; userId: string | null }, answers: Partial<Deps> = {}) {
  const { privateKey, publicKey } = seedPair(randomBytes(32));
  const store = memory();
  const { token } = await issuePairing(person, { now: NOW, privateKey, store, jti: "test-token-1" });
  const refused = (work: string) => async () => {
    throw new Error(`should not ${work}`);
  };
  const deps: Deps = {
    now: NOW,
    publicKey,
    store,
    account: async () => ({ name: "Pet Shop do Lago", balance: 350 }),
    mayWrite: async () => true,
    secondsToWait: () => null,
    profile: refused("query"),
    annotate: refused("annotate"),
    saveLeads: refused("save"),
    ...answers,
  };
  return { token, store, deps };
}

describe("person behind the code", () => {
  const ACTIONS = [["GET", "account"], ["POST", "profile"], ["POST", "leads"], ["POST", "report"], ["POST", "pre-analysis"], ["POST", "revoke"]] as const;

  it("asks at each use whether the person who paired may still write", async () => {
    const asked: string[] = [];
    let allowed = true;
    const { token, deps } = await pairedBrowser(PERSON, {
      mayWrite: async (accountId, userId) => {
        asked.push(`${accountId}:${userId}`);
        return allowed;
      },
    });
    assert.equal((await execute("GET", "account", token, null, deps)).status, 200);
    allowed = false;
    for (const [method, action] of ACTIONS) {
      assert.deepEqual(await execute(method, action, token, {}, deps), { status: 401, body: { ok: false, code: "revoked" } }, action);
    }
    allowed = true;
    assert.equal((await execute("GET", "account", token, null, deps)).status, 200);
    assert.deepEqual([...new Set(asked)], ["account-1:person-1"]);
  });

  it("a code stored without a person works until it expires, at most 7 days", async () => {
    const { token, deps, store } = await pairedBrowser({ accountId: "account-1", userId: null }, { mayWrite: async () => false });
    const { userId, ...before } = store.data.get("test-token-1")!;
    assert.equal(userId, null);
    for (const entry of [{ ...before, userId }, before]) {
      store.data.set("test-token-1", entry);
      assert.equal((await execute("GET", "account", token, null, deps)).status, 200);
      const later = await execute("GET", "account", token, null, { ...deps, now: NOW + 7 * 24 * 60 * 60 * 1000 });
      assert.deepEqual(later, { status: 401, body: { ok: false, code: "expired" } });
    }
  });
});

describe("hourly limits", () => {
  const item = { name: "Odonto Oriente", rating: 5, reviewCount: 199, category: "Dentista", address: "Av. T-63, 1", phone: "", website: "", mapsLink: "", cid: "48047445637603071", placeId: null };
  const BODIES = {
    profile: { cid: "99887766" },
    leads: { search: "dentista", items: [item] },
    report: { url: "https://www.google.com/maps", selector: "h1", message: "no button", version: "0.3.0" },
  };

  it("over the limit, answers 429 with the seconds to wait and does no work", async () => {
    const counted: string[] = [];
    const { token, deps } = await pairedBrowser(PERSON, {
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
