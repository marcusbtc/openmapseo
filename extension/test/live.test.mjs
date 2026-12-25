import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { pairing, watch } from "../lib/live.mjs";

const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function until(ready) {
  const deadline = Date.now() + 10_000;
  while (!ready() && Date.now() < deadline) await pause(5);
}

function setup() {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "https://www.google.com/maps", pretendToBeVisual: true });
  const doc = dom.window.document;
  const own = doc.createElement("div");
  let changes = 0;
  const stop = watch({ window: dom.window, doc, own, onChange: () => (changes += 1), wait: 10, interval: 20 });
  return { dom, doc, own, stop, count: () => changes };
}

test("a change of address without a reload is noticed", async () => {
  const { dom, stop, count } = setup();
  dom.window.history.pushState({}, "", "/maps/place/Loja/data=!1s0x1:0x5f5e0ff1");
  await until(() => count() > 0);
  stop();
  assert.equal(count(), 1);
});

test("what Google adds is noticed, and the own panel does not start a loop", async () => {
  const { doc, own, stop, count } = setup();
  doc.body.append(own);
  await pause(60);
  assert.equal(count(), 0);
  doc.body.append(doc.createElement("section"));
  await until(() => count() > 0);
  stop();
  doc.body.append(doc.createElement("section"));
  await pause(60);
  assert.equal(count(), 1);
});

test("the buttons wait while the address and the profile on the screen disagree", () => {
  let clock = 0;
  const stateOf = pairing({ wait: 1500, now: () => clock });
  const first = { place: "cid:1", name: "Loja A", confirmed: true };
  assert.equal(stateOf(first), "match");
  clock = 9000;
  assert.equal(stateOf({ ...first, name: "Loja B", confirmed: false }), "stale", "the screen changed before the address");
  assert.equal(stateOf({ place: "cid:2", name: "Loja A", confirmed: false }), "settling", "the address changed before the screen");
  assert.equal(stateOf({ place: "cid:2", name: "Loja B", confirmed: true }), "match");
});

test("a profile whose name is written differently in the address shows after a pause", () => {
  let clock = 0;
  const stateOf = pairing({ wait: 1500, now: () => clock });
  const translated = { place: "cid:3", name: "Tokyo Tower", confirmed: false };
  assert.equal(stateOf(translated), "settling");
  clock = 1499;
  assert.equal(stateOf(translated), "settling");
  clock = 1500;
  assert.equal(stateOf(translated), "match");
});
