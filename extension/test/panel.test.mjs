import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { draw, placeHost } from "../lib/panel.mjs";

const TEXTS = { name: "Open Map SEO", quick: "Quick analysis", full: "Full analysis", opening: "Opening…", credits: (n) => `${n} credits` };

function setup(body = "") {
  const doc = new JSDOM(`<!doctype html><body>${body}</body>`).window.document;
  const host = doc.createElement("div");
  const clicks = [];
  const paint = (more = {}) => draw(host, { texts: TEXTS, server: { quick: 2, full: 5 }, busy: null, stylesheet: "panel.css", onAnalyze: (depth) => clicks.push(depth), ...more });
  const buttons = () => [...host.shadowRoot.querySelectorAll("button")];
  return { doc, host, clicks, paint, buttons };
}

test("there are only two buttons, each with its price, and each asks for its own analysis", () => {
  const { paint, buttons, clicks, host } = setup();
  paint();
  assert.deepEqual(buttons().map((button) => [...button.querySelectorAll(".words > span")].map((part) => part.textContent)), [["Quick analysis", "2 credits"], ["Full analysis", "5 credits"]]);
  assert.equal(host.shadowRoot.textContent, "Quick analysis2 creditsFull analysis5 credits");
  for (const button of buttons()) button.click();
  assert.deepEqual(clicks, ["quick", "full"]);
});

test("while one analysis opens, no second click goes out", () => {
  const { paint, buttons, clicks } = setup();
  paint({ busy: "full" });
  assert.deepEqual(buttons().map((button) => button.disabled), [true, true]);
  assert.equal(buttons()[1].querySelector(".label").textContent, "Opening…");
  for (const button of buttons()) button.click();
  assert.deepEqual(clicks, []);
});

test("a server that sells nothing shows no price, and painting again repeats nothing", () => {
  const { paint, buttons, host } = setup();
  paint();
  paint({ server: { quick: null, full: null } });
  assert.deepEqual(buttons().map((button) => button.textContent), ["Quick analysis", "Full analysis"]);
  assert.equal(host.shadowRoot.querySelectorAll("link").length, 1);
});

test("the buttons go right above the profile, inside it, and stay there", () => {
  const { doc, host } = setup('<div role="main"><img><div id="header"></div></div>');
  const before = doc.querySelector("#header");
  placeHost(host, { where: "maps", before });
  placeHost(host, { where: "maps", before });
  assert.deepEqual([...doc.querySelector('[role="main"]').children].map((node) => node.localName), ["img", "div", "div"]);
  assert.equal(before.previousSibling, host);
  assert.equal(host.dataset.where, "maps");
});
