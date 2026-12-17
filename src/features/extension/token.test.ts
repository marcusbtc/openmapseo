import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import { verifyToken } from "../../../extension/lib/pairing.mjs";
import { openToken, signToken, seedPair } from "./token";

describe("extension token", () => {
  it("the extension accepts the token the server signs", async () => {
    const { privateKey, publicKey } = seedPair(randomBytes(32));
    const now = 1_700_000_000_000;
    const token = signToken(privateKey, { v: 1, exp: 1_700_000_060, jti: "test-token-1" });
    const open = openToken(token, publicKey, now);
    assert.equal(open.ok, true);
    const verdict = await verifyToken(token, publicKey, () => now);
    assert.deepEqual(verdict, { ok: true, token });
  });

  it("rejects a token from another key", async () => {
    const ours = seedPair(randomBytes(32));
    const other = generateKeyPairSync("ed25519");
    const token = signToken(ours.privateKey, { v: 1, exp: 1_700_000_060, jti: "test-token-1" });
    const x = other.publicKey.export({ format: "jwk" }).x;
    assert.equal(typeof x, "string");
    const publicValue = new Uint8Array(Buffer.from(x as string, "base64url"));
    assert.equal(openToken(token, publicValue, 1_700_000_000_000).ok, false);
    const verdict = await verifyToken(token, publicValue, () => 1_700_000_000_000);
    assert.equal(verdict.ok, false);
  });
});
