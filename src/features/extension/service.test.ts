import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import type { ExtensionListing } from "./profile";
import { issuePairing, execute, type Store, type Entry } from "./service";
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
      profile: async (): Promise<ExtensionListing> => {
        throw new Error("should not query");
      },
      annotate: async () => {},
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
