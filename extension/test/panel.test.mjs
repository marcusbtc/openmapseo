import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { draw, placeHost } from "../lib/panel.mjs";

const TEXTS = { name: "Open Map SEO", quick: "Quick analysis", full: "Full analysis", opening: "Opening…", credits: (n) => `${n} credits` };
const BUSINESS = { where: "search", place: "cid:43598336603127540", name: "<b>Mercado</b>" };

function setup(body = "") {
  const doc = new JSDOM(`<!doctype html><body>${body}</body>`).window.document;
  const host = doc.createElement("div");
  const clicks = [];
  const paint = (more = {}) => draw(host, { business: BUSINESS, texts: TEXTS, server: { quick: 2, full: 5 }, busy: null, stylesheet: "panel.css", onAnalyze: (depth) => clicks.push(depth), ...more });
  const buttons = () => [...host.shadowRoot.querySelectorAll("button")];
  return { doc, host, clicks, paint, buttons };
}

test("there are two buttons, each with its price, and each asks for its own analysis", () => {
  const { paint, buttons, clicks, host } = setup();
  paint();
  assert.deepEqual(buttons().map((button) => [...button.children].map((part) => part.textContent)), [["Quick analysis", "2 credits"], ["Full analysis", "5 credits"]]);
  assert.equal(host.shadowRoot.querySelectorAll("a, input, select, textarea").length, 0);
  for (const button of buttons()) button.click();
  assert.deepEqual(clicks, ["quick", "full"]);
});

test("while one analysis opens, no second click goes out", () => {
  const { paint, buttons, clicks } = setup();
  paint({ busy: "full" });
  assert.deepEqual(buttons().map((button) => button.disabled), [true, true]);
  assert.equal(buttons()[1].firstChild.textContent, "Opening…");
  for (const button of buttons()) button.click();
  assert.deepEqual(clicks, []);
});

test("a server that sells nothing shows no price, and painting again repeats nothing", () => {
  const { paint, buttons, host } = setup();
  paint();
  paint({ server: { quick: null, full: null } });
  assert.deepEqual(buttons().map((button) => button.textContent), ["Quick analysis", "Full analysis"]);
  assert.equal(host.shadowRoot.querySelectorAll("link").length, 1);
  assert.equal(host.shadowRoot.querySelector(".business").textContent, "<b>Mercado</b>");
});

test("the panel goes on top of the Search side panel, and on the edge in Maps", () => {
  const { doc, host } = setup('<div id="rhs"><p>Google</p></div>');
  placeHost(doc, host, BUSINESS);
  assert.equal(doc.querySelector("#rhs").firstChild, host);
  assert.equal(host.dataset.place, "side");
  placeHost(doc, host, { ...BUSINESS, where: "maps" });
  assert.equal(host.parentNode, doc.documentElement);
  assert.equal(host.dataset.place, "edge");
});
