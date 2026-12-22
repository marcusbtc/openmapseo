import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { watch } from "../lib/live.mjs";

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
