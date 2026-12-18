import assert from "node:assert/strict";
import test from "node:test";
import { allowedBody, validOrigin, call } from "../lib/api.mjs";
import { memoryStore } from "../lib/pairing.mjs";
import { loadAccount } from "../lib/account.mjs";
import { remember } from "../lib/seen.mjs";
import { emit, keyPair, validPayload, clock } from "./helpers.mjs";
import { savePairing } from "../lib/pairing.mjs";

test("the API calls only the app origin and rejects HTML", () => {
  assert.equal(validOrigin("http://localhost:3000"), true);
  assert.equal(validOrigin("https://maps.googleapis.com"), false);
  assert.equal(validOrigin("https://www.google.com"), false);
  assert.equal(allowedBody({ html: "<div></div>" }), false);
  assert.equal(allowedBody({ placeId: "ChIJpetshopdolago", depth: "quick", hidePending: false }), true);
  assert.equal(allowedBody({ search: "<script>" }), false);
});

test("the popup asks for the real account with the paired token", async () => {
  const keys = keyPair();
  const now = clock(1_700_000_000_000);
  const raw = emit(keys.privateKey, validPayload(1_700_000_060));
  const store = memoryStore();
  await savePairing(store, raw, keys.raw, now);
  const urls = [];
  const account = await loadAccount(
    store,
    "http://localhost:3000",
    keys.raw,
    async (appOrigin, path) => {
      urls.push(`${appOrigin}${path}`);
      return { ok: true, name: "Pet Shop do Lago", credits: 350 };
    },
    now,
  );
  assert.equal(account.name, "Pet Shop do Lago");
  assert.equal(account.credits, 350);
  assert.equal(urls[0], "http://localhost:3000/api/extension/account");
});

test("a revoked token leaves the storage", async () => {
  const keys = keyPair();
  const now = clock(1_700_000_000_000);
  const raw = emit(keys.privateKey, validPayload(1_700_000_060));
  const store = memoryStore();
  await savePairing(store, raw, keys.raw, now);
  const account = await loadAccount(store, "http://localhost:3000", keys.raw, async () => ({ ok: false, code: "revoked" }), now);
  assert.equal(account.state, "signedOut");
  assert.equal(await store.read(), null);
});

test("call does not follow a path to another host", async () => {
  let called = false;
  const response = await call("http://localhost:3000", "https://www.google.com/maps", "token", null, async () => {
    called = true;
    return new Response("{}");
  });
  assert.equal(response.ok, false);
  assert.equal(called, false);
});

test("the recent list keeps five profiles and rejects at signs", () => {
  let list = [];
  for (let i = 1; i <= 6; i += 1) list = remember(list, { name: `Loja ${i}`, placeId: `ChIJ${i}`, cid: String(i) });
  assert.equal(list.length, 5);
  assert.equal(list[0].name, "Loja 6");
  assert.deepEqual(remember([{ name: "Pet Shop do Lago", placeId: "ChIJ1", cid: "1" }], { name: "owner@example.com", placeId: "ChIJ2" })[0].name, "Pet Shop do Lago");
});

test("an app that cannot be reached answers a failure instead of throwing", async () => {
  const unreachable = async () => {
    throw new TypeError("Failed to fetch");
  };
  assert.deepEqual(await call("http://localhost:3000", "/api/extension/account", "token", null, unreachable), { ok: false, code: "response" });
  const keys = keyPair();
  const now = clock(1_700_000_000_000);
  const store = memoryStore();
  await savePairing(store, emit(keys.privateKey, validPayload(1_700_000_060)), keys.raw, now);
  const account = await loadAccount(store, "http://localhost:3000", keys.raw, (origin, path, token, body) => call(origin, path, token, body, unreachable), now);
  assert.equal(account.state, "paired");
  assert.equal(account.notice, "response");
  assert.notEqual(await store.read(), null);
});

test("a Maps list goes out only as plain business fields, at most 120", () => {
  const item = { name: "Odonto Oriente", rating: 5, reviewCount: 199, category: "Dentista", address: "Rua 1", phone: "+55 62 3333-4444", website: "https://odonto.example/", mapsLink: "https://www.google.com/maps?cid=1", cid: "1", placeId: null };
  assert.equal(allowedBody({ search: "dentista goiania", items: [item] }), true);
  assert.equal(allowedBody({ search: "dentista goiania", items: Array.from({ length: 120 }, () => item) }), true);
  assert.equal(allowedBody({ search: "dentista goiania", items: Array.from({ length: 121 }, () => item) }), false);
  assert.equal(allowedBody({ items: [{ ...item, html: "x" }] }), false);
  assert.equal(allowedBody({ items: [{ ...item, name: "<img src=x>" }] }), false);
  assert.equal(allowedBody({ items: [{ ...item, rating: { value: 5 } }] }), false);
  assert.equal(allowedBody({ items: "Odonto Oriente" }), false);
  assert.equal(allowedBody({ items: [null] }), false);
});
