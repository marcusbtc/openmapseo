import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { readAndStamp, samePlace, watch } from "../lib/live.mjs";

function page(url) {
  const dom = new JSDOM(`<!doctype html><html><body><div role="feed"></div></body></html>`, { url, pretendToBeVisual: true });
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: 320, height: 90, top: 0, left: 0, right: 320, bottom: 90, x: 0, y: 0, toJSON() {} };
  };
  return dom;
}

function insert(dom, names) {
  const feed = dom.window.document.querySelector("[role='feed']");
  for (const name of names) {
    const card = dom.window.document.createElement("div");
    card.setAttribute("role", "article");
    card.setAttribute("aria-label", name);
    card.textContent = name;
    feed?.append(card);
  }
}

async function until(ready) {
  const deadline = Date.now() + 10_000;
  while (!ready() && Date.now() < deadline) await new Promise((ok) => setTimeout(ok, 5));
}

const badges = (doc) => [...doc.querySelectorAll(".og-rank")].map((n) => n.textContent);

test("cards Maps adds after loading get a number, without a repeated badge", async () => {
  const dom = page("https://www.google.com/maps/search/pet+shop/@-25.5,-54.5,14z");
  const doc = dom.window.document;
  readAndStamp(doc);
  assert.equal(doc.querySelectorAll(".og-rank").length, 0);
  const stop = watch({ window: dom.window, doc, onChange: () => readAndStamp(doc), wait: 10, interval: 20 });
  insert(dom, ["Pet Shop do Lago", "Banho e Tosa Iguaçu", "Casa do Bicho"]);
  await until(() => badges(doc).length === 3);
  assert.deepEqual(badges(doc), ["1", "2", "3"]);
  insert(dom, ["Mundo Pet", "Pet Center"]);
  await until(() => badges(doc).length === 5);
  stop();
  const cards = [...doc.querySelectorAll("[role='article']")];
  assert.equal(cards.length, 5);
  for (const card of cards) assert.equal(card.querySelectorAll(".og-rank").length, 1);
  assert.deepEqual(cards.map((c) => c.querySelector(".og-rank")?.textContent), ["1", "2", "3", "4", "5"]);
});

test("navigating without reloading changes the URL and the CID is read again", async () => {
  const dom = page("https://www.google.com/maps/search/pet+shop/@-25.5,-54.5,14z");
  const doc = dom.window.document;
  const readItems = [];
  const stop = watch({ window: dom.window, doc, onChange: () => readItems.push(readAndStamp(doc)), wait: 10, interval: 20 });
  dom.window.history.pushState({}, "", "/maps/place/Pet+Shop+do+Lago/@-25.51,-54.58,17z/data=!4m6!3m5!1s0x94f690a1:0x5f5e0ff!8m2!3d-25.5163!4d-54.5854");
  await until(() => readItems.at(-1)?.kind === "profile");
  stop();
  const last = readItems.at(-1);
  assert.equal(last?.kind, "profile");
  assert.equal(last?.cid, String(0x5f5e0ff));
});

test("samePlace compares only the place identity", () => {
  const a = { kind: "profile", cid: "1", placeId: null, latitude: 1, longitude: 2 };
  assert.equal(samePlace(a, { ...a, cards: [] }), true);
  assert.equal(samePlace(a, { ...a, cid: "2" }), false);
  assert.equal(samePlace(null, a), false);
});

test("the card title comes from the link aria-label, as on Maps, not from the whole text", () => {
  const dom = page("https://www.google.com/maps/search/pet+shop");
  const doc = dom.window.document;
  const card = doc.createElement("div");
  card.setAttribute("role", "article");
  const link = doc.createElement("a");
  link.setAttribute("aria-label", "All Pets Pet Shop");
  link.setAttribute("href", "https://www.google.com/maps/place/All+Pets");
  card.append(link, "All Pets Pet Shop 4.8 Pet store · Av. Paraná");
  doc.querySelector("[role='feed']")?.append(card);
  assert.equal(readAndStamp(doc).cards[0]?.title, "All Pets Pet Shop");
});

test("a profile opened from the list keeps every result numbered and leaves the profile rows alone", () => {
  const dom = page("https://www.google.com/maps/search/pet+shop/@-25.5,-54.5,14z");
  const doc = dom.window.document;
  insert(dom, ["Pet Shop do Lago", "Banho e Tosa Iguaçu", "Casa do Bicho"]);
  readAndStamp(doc);
  dom.reconfigure({ url: "https://www.google.com/maps/place/Pet+Shop+do+Lago/data=!4m7!3m6!1s0x94f6:0xfb3464ae6a4b2d92!8m2!3d-25.5!4d-54.5" });
  doc.querySelector("[role='article'] > .og-rank")?.remove();
  const address = doc.createElement("button");
  address.setAttribute("data-item-id", "address");
  address.textContent = "Av. Brasil, 100";
  const sponsored = doc.createElement("div");
  sponsored.setAttribute("role", "article");
  sponsored.textContent = "Sponsored place";
  doc.body.append(address, sponsored);
  const request = readAndStamp(doc);
  assert.equal(request.kind, "profile");
  assert.deepEqual([...doc.querySelectorAll("[role='feed'] .og-rank")].map((n) => n.textContent), ["1", "2", "3"]);
  assert.equal(address.querySelector(".og-rank"), null);
  assert.equal(sponsored.querySelector(".og-rank"), null);
});

test("a profile opened on its own gets no number on its rows", () => {
  const dom = new JSDOM(`<!doctype html><html><body><button data-item-id="address">Av. Brasil, 100</button></body></html>`, {
    url: "https://www.google.com/maps/place/Pet+Shop+do+Lago/data=!4m7!3m6!1s0x94f6:0xfb3464ae6a4b2d92!8m2!3d-25.5!4d-54.5",
    pretendToBeVisual: true,
  });
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: 320, height: 40, top: 0, left: 0, right: 320, bottom: 40, x: 0, y: 0, toJSON() {} };
  };
  assert.equal(readAndStamp(dom.window.document).kind, "profile");
  assert.equal(dom.window.document.querySelectorAll(".og-rank").length, 0);
});
