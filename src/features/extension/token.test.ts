import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import { openToken, signToken, seedPair } from "./token";

describe("extension token", () => {
  it("accepts the token the server signs until it expires", () => {
    const { privateKey, publicKey } = seedPair(randomBytes(32));
    const now = 1_700_000_000_000;
    const token = signToken(privateKey, { v: 1, exp: 1_700_000_060, jti: "test-token-1" });
    assert.equal(openToken(token, publicKey, now).ok, true);
    assert.equal(openToken(token, publicKey, now + 60_000).ok, false);
  });

  it("rejects a token from another key", () => {
    const ours = seedPair(randomBytes(32));
    const other = generateKeyPairSync("ed25519");
    const token = signToken(ours.privateKey, { v: 1, exp: 1_700_000_060, jti: "test-token-1" });
    const x = other.publicKey.export({ format: "jwk" }).x;
    assert.equal(typeof x, "string");
    const publicValue = new Uint8Array(Buffer.from(x as string, "base64url"));
    assert.equal(openToken(token, publicValue, 1_700_000_000_000).ok, false);
  });
});
