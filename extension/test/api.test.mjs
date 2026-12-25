import assert from "node:assert/strict";
import test from "node:test";
import { startAnalysis, validOrigin } from "../lib/api.mjs";

const SERVER = { origin: "http://localhost:3000", quick: 2, full: 5 };
const ORDER = { place: "cid:43598336603127540", depth: "full" };
const FORM = "http://localhost:3000/app/pre-analysis?placeId=cid%3A43598336603127540&depth=full";

const answering = (body) => async () => new Response(JSON.stringify(body));

test("the server is an app address, never Google", () => {
  assert.equal(validOrigin("http://localhost:3000"), true);
  assert.equal(validOrigin("https://maps.googleapis.com"), false);
  assert.equal(validOrigin("https://www.google.com"), false);
  assert.equal(validOrigin("https://openmapseo.com/app"), false);
  assert.equal(validOrigin("javascript:alert(1)"), false);
});

test("a click sends the place, the depth and the price the button showed, with the app session", async () => {
  const calls = [];
  const url = await startAnalysis(SERVER, ORDER, async (address, options) => {
    calls.push({ address, options });
    return new Response(JSON.stringify({ ok: true, openUrl: "/app/pre-analysis?placeId=x&start=t" }));
  });
  assert.equal(url, "http://localhost:3000/app/pre-analysis?placeId=x&start=t");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].address, "http://localhost:3000/api/extension/start");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.credentials, "include");
  assert.deepEqual(JSON.parse(calls[0].options.body), { place: "cid:43598336603127540", depth: "full", credits: 5 });
});

test("when the app says no, answers junk or cannot be reached, the filled form opens instead", async () => {
  const offline = async () => {
    throw new TypeError("Failed to fetch");
  };
  const page = async () => new Response("<!doctype html>");
  for (const request of [offline, page, answering({ ok: false, code: "signedOut" }), answering({ ok: true }), answering({ ok: true, openUrl: "https://evil.example/" }), answering({ ok: true, openUrl: "//evil.example/app/pre-analysis?" })]) {
    assert.equal(await startAnalysis(SERVER, ORDER, request), FORM);
  }
});

test("when the app asks to wait, the filled form opens after one request", async () => {
  let requests = 0;
  const busy = async () => {
    requests += 1;
    return Response.json({ ok: false, code: "rate_limited" }, { status: 429, headers: { "Retry-After": "1800" } });
  };
  assert.equal(await startAnalysis(SERVER, ORDER, busy), FORM);
  assert.equal(requests, 1);
});

test("nothing is sent to a server address that is not valid", async () => {
  let called = false;
  await assert.rejects(startAnalysis({ ...SERVER, origin: "https://www.google.com" }, ORDER, async () => {
    called = true;
    return new Response("{}");
  }));
  assert.equal(called, false);
});
