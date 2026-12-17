import assert from "node:assert/strict";
import test from "node:test";
import { PUBLIC_KEY } from "../lib/public-key.mjs";
import { chromeStore, memoryStore, savePairing, readPairing } from "../lib/pairing.mjs";
import { emit, keyPair, validPayload, clock } from "./helpers.mjs";

const NOW = 1_700_000_000_000;
const EXP = 1_700_000_060;

function goodToken(keys, extra = {}) {
  return emit(keys.privateKey, { ...validPayload(EXP), ...extra });
}

test("stores the signed token and a second write keeps the same value", async () => {
  const keys = keyPair();
  const store = memoryStore();
  const raw = goodToken(keys);
  const first = await savePairing(store, raw, keys.raw, clock(NOW));
  const second = await savePairing(store, raw, keys.raw, clock(NOW));
  assert.deepEqual(first, { ok: true, state: "paired" });
  assert.deepEqual(second, { ok: true, state: "paired" });
  assert.equal(await store.read(), raw);
  assert.deepEqual(await readPairing(store, keys.raw, clock(NOW)), { state: "paired" });
  assert.equal(await store.read(), raw);
});

test("rejects an id, an email and an unsigned token, and the storage stays empty", async () => {
  const keys = keyPair();
  const store = memoryStore();
  const now = clock(NOW);
  const withEmail = await savePairing(
    store,
    goodToken(keys, { email: "owner@example.com", id: "123" }),
    keys.raw,
    now,
  );
  const withoutSignature = await savePairing(store, "id-e-email", keys.raw, now);
  const otherKey = keyPair();
  const swappedSignature = await savePairing(store, goodToken(keys), otherKey.raw, now);
  assert.equal(withEmail.ok, false);
  assert.equal(withEmail.code, "forbidden-field");
  assert.equal(withoutSignature.ok, false);
  assert.equal(withoutSignature.code, "malformed");
  assert.equal(swappedSignature.ok, false);
  assert.equal(swappedSignature.code, "signature");
  assert.equal(await store.read(), null);
});

test("an expired or tampered token leaves the storage", async () => {
  const keys = keyPair();
  const raw = goodToken(keys);
  const store = memoryStore();
  await savePairing(store, raw, keys.raw, clock(NOW));
  const read = await readPairing(store, keys.raw, clock((EXP + 1) * 1000));
  assert.deepEqual(read, { state: "signedOut" });
  assert.equal(await store.read(), null);

  const parts = raw.split(".");
  const swap = parts[2][0] === "A" ? "B" : "A";
  const other = memoryStore(`${parts[0]}.${parts[1]}.${swap}${parts[2].slice(1)}`);
  const tampered = await readPairing(other, keys.raw, clock(NOW));
  assert.deepEqual(tampered, { state: "signedOut" });
  assert.equal(await other.read(), null);
});

test("the Chrome storage writes only the token string under openmapseo.pairing", async () => {
  const keys = keyPair();
  const raw = goodToken(keys);
  const data = {};
  const writes = [];
  const area = {
    async get(key) {
      return { [key]: data[key] };
    },
    async set(obj) {
      writes.push(obj);
      Object.assign(data, obj);
    },
    async remove(key) {
      delete data[key];
    },
  };
  const store = chromeStore(area);
  await savePairing(store, raw, keys.raw, clock(NOW));
  await store.write({ id: "1", email: "owner@example.com" });
  assert.deepEqual(writes, [{ "openmapseo.pairing": raw }]);
  assert.deepEqual(data, { "openmapseo.pairing": raw });
  assert.equal(JSON.stringify(data).includes("email"), false);
});

test("an identifier with an address does not enter the storage", async () => {
  const keys = keyPair();
  const store = memoryStore();
  const verdict = await savePairing(
    store,
    goodToken(keys, { jti: "owner@example.com" }),
    keys.raw,
    clock(NOW),
  );
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, "malformed");
  assert.equal(await store.read(), null);
});

test("the built-in key has 32 bytes and rejects a token from another key", async () => {
  assert.equal(PUBLIC_KEY.byteLength, 32);
  const keys = keyPair();
  const verdict = await savePairing(
    memoryStore(),
    goodToken(keys),
    PUBLIC_KEY,
    clock(NOW),
  );
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, "signature");
});
