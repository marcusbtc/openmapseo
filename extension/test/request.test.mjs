import assert from "node:assert/strict";
import test from "node:test";
import { number, categoryUrl } from "../lib/cards.mjs";
import { profileBody, requestFromReading } from "../lib/request.mjs";

const HREF = "https://www.google.com/maps/place/Pet+Shop+do+Lago/@-25.5400,-54.5800,17z/data=!4m6!3m5!1sChIJpetshopdolago!8m2!3d-25.5163!4d-54.5854";

test("numbers only the visible cards, in screen order", () => {
  const cards = number([
    { title: "Off screen", category: "Pet shop", width: 0, height: 0 },
    { title: "Pet Shop do Lago", category: "Pet shop", width: 320, height: 80 },
    { title: "Banho e Tosa Iguaçu", category: "Tosador de animais", width: 320, height: 80 },
  ]);
  assert.deepEqual(cards.map((card) => [card.rank, card.title]), [
    [1, "Pet Shop do Lago"],
    [2, "Banho e Tosa Iguaçu"],
  ]);
});

test("the request sends identifiers and drops HTML", () => {
  const request = requestFromReading({
    href: HREF,
    html: "<html><body>secret</body></html>",
    outerHTML: "<div>secret</div>",
    cards: [{ title: "<b>hidden</b>", category: "Pet shop", width: 10, height: 10 }, { title: "Pet Shop do Lago", category: "Pet shop", width: 10, height: 10 }],
    questions: [{ id: "1", text: "<p>secret</p>" }, { id: "2", text: "Aceitam gatos?" }],
  });
  const json = JSON.stringify(request);
  assert.equal(json.includes("secret"), false);
  assert.equal(json.includes("<"), false);
  assert.equal(request.placeId, "ChIJpetshopdolago");
  assert.equal(request.latitude, -25.5163);
  assert.equal(request.cards[0].title, "Pet Shop do Lago");
  assert.deepEqual(request.questions, [{ id: "2", text: "Aceitam gatos?" }]);
  const body = profileBody(request);
  assert.deepEqual(Object.keys(body).sort(), ["cid", "invite", "kgId", "latitude", "longitude", "placeId", "search"]);
  assert.equal(JSON.stringify(body).includes("Aceitam"), false);
});

test("the category chip opens a Maps search", () => {
  assert.equal(categoryUrl("Pet shop"), "https://www.google.com/maps/search/Pet%20shop");
});
