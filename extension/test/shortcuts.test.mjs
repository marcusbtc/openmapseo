import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { shortcuts, listCategories, searchLink } from "../lib/shortcuts.mjs";
import { INITIAL_STATE, panelModel } from "../lib/panel.mjs";
import { EN_TEXTS } from "../lib/popup-model.mjs";
import { readUrl } from "../lib/urls.mjs";
import { readPage } from "../lib/page.mjs";
import { requestFromReading } from "../lib/request.mjs";
import { readFileSync } from "node:fs";

const ORIGIN = "https://app.openmapseo.example";
const PLACE = {
  kind: "profile",
  cid: "13701608205067440047",
  placeId: "ChIJpetshopdolago",
  featureId: "0x94f69bb168e07f73:0xbe2f6c8ae5f6a0af",
  latitude: -25.4929461,
  longitude: -54.5748205,
  label: "All Pets Pet Shop",
  search: null,
  cards: [],
};

const byId = (list) => Object.fromEntries(list.map((b) => [b.id, b]));

test("a place page has a shortcut to each app feature, with its cost and the place in the URL", () => {
  const list = byId(shortcuts(PLACE, ORIGIN, EN_TEXTS));
  for (const id of ["pre-analysis", "categories-profile", "reviews", "posts", "card"]) assert.ok(list[id], id);
  const profile = new URL(String(list["categories-profile"].href));
  assert.equal(profile.origin, ORIGIN);
  assert.equal(profile.pathname, "/app/categories");
  assert.equal(profile.searchParams.get("mode"), "profile");
  assert.equal(profile.searchParams.get("placeId"), PLACE.placeId);
  assert.equal(profile.searchParams.get("cid"), PLACE.cid);
  assert.equal(new URL(String(list.reviews.href)).pathname, "/app/reviews/analyze");
  assert.equal(new URL(String(list.reviews.href)).searchParams.get("limit"), "1000");
  assert.equal(new URL(String(list.posts.href)).pathname, "/app/posts/analyze");
  assert.equal(new URL(String(list.card.href)).pathname, "/app/review-card");
  assert.equal(new URL(String(list["pre-analysis"].href)).searchParams.get("placeId"), PLACE.placeId);
  assert.match(String(list["categories-profile"].label), /5 credits/);
  assert.match(String(list.reviews.label), /up to 20 credits/);
  assert.match(String(list.posts.label), /5 credits/);
  assert.match(String(list.card.label), /0 credits/);
  assert.equal(list.hotel, undefined);
  for (const button of Object.values(list)) assert.equal(button.action, "shortcut");
});

test("hotel reviews show only when the place is a hotel, at the listed price (3 credits)", () => {
  const list = byId(shortcuts({ ...PLACE, label: "Lider Palace Hotel" }, ORIGIN, EN_TEXTS, "3-star hotel"));
  const hotel = new URL(String(list.hotel.href));
  assert.equal(hotel.pathname, "/app/reviews/analyze");
  assert.equal(hotel.searchParams.get("hotel"), "1");
  assert.match(String(list.hotel.label), /Hotel reviews · 3 credits$/);
});

test("on a Maps search the categories shortcut carries the keyword and the URL coordinates", () => {
  const url = readUrl("https://www.google.com/maps/search/pet+shop/@-25.5163,-54.5854,14z?hl=en");
  assert.equal(url?.kind, "list");
  assert.equal(url?.search, "pet shop");
  assert.equal(url?.centerLat, -25.5163);
  assert.equal(url?.centerLng, -54.5854);
  const list = byId(shortcuts({ ...url, cards: [] }, ORIGIN, EN_TEXTS));
  const cat = new URL(String(list["categories-keyword"].href));
  assert.equal(cat.pathname, "/app/categories");
  assert.equal(cat.searchParams.get("mode"), "keyword");
  assert.equal(cat.searchParams.get("q"), "pet shop");
  assert.equal(cat.searchParams.get("lat"), "-25.5163");
  assert.equal(cat.searchParams.get("lng"), "-54.5854");
  assert.match(String(list["categories-keyword"].label), /5 credits/);
  assert.equal(list.reviews, undefined);
});

test("without pairing there is no app shortcut, but the Search link stays", () => {
  assert.deepEqual(shortcuts(PLACE, null, EN_TEXTS), []);
  const model = panelModel(INITIAL_STATE, EN_TEXTS, { ...PLACE, shortcuts: [] });
  const searchQuery = model.buttons.find((b) => b.action === "view-research");
  assert.equal(searchQuery?.href, "https://local.google.com/place?id=13701608205067440047&use=srp");
  assert.equal(searchLink("abc"), null);
  assert.ok(model.rows.some((l) => l.label === EN_TEXTS.panel_feature.message && l.value === PLACE.featureId));
});

test("the feature_id comes from the place URL", () => {
  const url = readUrl("https://www.google.com/maps/place/All+Pets/@-25.49,-54.61,14z/data=!4m6!3m5!1s0x94f69bb168e07f73:0xbe2f6c8ae5f6a0af!8m2!3d-25.4929461!4d-54.5748205");
  assert.equal(url?.featureId, "0x94f69bb168e07f73:0xbe2f6c8ae5f6a0af");
});

test("the panel shows the shortcuts it got and a chip with the count for each category in the list", () => {
  const buttons = shortcuts(PLACE, ORIGIN, EN_TEXTS);
  const model = panelModel(INITIAL_STATE, EN_TEXTS, { ...PLACE, shortcuts: buttons });
  assert.equal(model.buttons.filter((b) => b.action === "shortcut").length, buttons.length);
  const chips = listCategories([
    { rank: 1, title: "A", category: "Pet store" },
    { rank: 2, title: "B", category: "Pet groomer" },
    { rank: 3, title: "C", category: "Pet store" },
    { rank: 4, title: "D", category: null },
  ]);
  assert.deepEqual(chips, [{ category: "Pet store", times: 2 }, { category: "Pet groomer", times: 1 }]);
  const list = panelModel(INITIAL_STATE, EN_TEXTS, { kind: "list", cards: [{ rank: 1, title: "A", category: "Pet store", href: "https://www.google.com/maps/search/Pet%20store" }] });
  assert.ok(list.buttons.some((b) => b.action === "category" && String(b.label).startsWith("Pet store")));
});

test("the card category comes from the text after the rating, as on the real Maps", () => {
  const dom = new JSDOM(`<!doctype html><div role="feed"><div role="article"><a aria-label="All Pets Pet Shop" href="/maps/place/x"></a><div>All Pets Pet Shop</div><span>4.8</span><span>(312)</span><span>Pet store</span><span>·</span><span>Av. Paraná, 6127</span></div></div>`, { url: "https://www.google.com/maps/search/pet+shop/@-25.5,-54.5,14z" });
  dom.window.HTMLElement.prototype.getBoundingClientRect = function () {
    return { width: 300, height: 80, top: 0, left: 0, right: 300, bottom: 80, x: 0, y: 0, toJSON() {} };
  };
  const request = requestFromReading(readPage(dom.window.document));
  assert.equal(request.cards[0]?.category, "Pet store");
});

test("the new labels exist in EN, PT and ES", () => {
  const keys = ["panel_cat_word", "panel_cat_profile", "panel_reviews_an", "panel_posts_an", "panel_card", "panel_hotel", "panel_search_view", "panel_feature", "panel_credits", "panel_up_to", "panel_pre_open"];
  for (const language of ["en", "pt_BR", "es"]) {
    const msgs = JSON.parse(readFileSync(new URL(`../_locales/${language}/messages.json`, import.meta.url), "utf8"));
    for (const key of keys) assert.ok(msgs[key]?.message, `${language}:${key}`);
  }
});

test("the review card is offered only once the Place ID is known, because the card needs it", () => {
  const url = readUrl("https://www.google.com/maps/place/Pet+Shop+do+Lago/data=!4m7!3m6!1s0x94f6:0xfb3464ae6a4b2d92!8m2!3d-25.5!4d-54.5");
  assert.equal(url?.placeId, null);
  const before = byId(shortcuts({ ...url, cards: [] }, ORIGIN, EN_TEXTS));
  assert.equal(before.card, undefined);
  assert.ok(before.reviews && before.posts && before["categories-profile"]);
  const after = byId(shortcuts({ ...url, placeId: "ChIJpetshopdolago", cards: [] }, ORIGIN, EN_TEXTS));
  assert.equal(new URL(String(after.card.href)).searchParams.get("placeId"), "ChIJpetshopdolago");
});
