import assert from "node:assert/strict";
import { describe, it } from "node:test";

type Button = { id: string; href: string };
type Extension = {
  shortcuts: (request: Record<string, unknown>, origin: string | null, texts: unknown, category?: string | null) => Button[];
};
const extensionRoot = "../../../extension/lib/";
const { shortcuts } = (await import(`${extensionRoot}shortcuts.mjs`)) as Extension;
const { EN_TEXTS } = (await import(`${extensionRoot}popup-model.mjs`)) as { EN_TEXTS: unknown };
const { REVIEWS_PRICE_PER_100, CARD_PRICE, CATEGORIES_PRICE, HOTEL_PRICE, POSTS_PRICE } = (await import(`${extensionRoot}prices.mjs`)) as Record<string, number>;
import { price } from "@/features/categories/price";
import { quote } from "@/features/gbp/prices";
import { COST, reviewCard, reviewsCost, readTarget } from "./target";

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

const params = (href: unknown) => Object.fromEntries(new URL(String(href)).searchParams);

describe("target from the extension", () => {
  it("reads back the place of each shortcut the extension builds", () => {
    for (const button of shortcuts(PLACE, ORIGIN, EN_TEXTS, "3-star hotel")) {
      const target = readTarget(params(button.href));
      assert.ok(target, String(button.id));
      if (button.id === "pre-analysis") {
        assert.equal(target.placeId, PLACE.placeId);
        continue;
      }
      assert.equal(target.placeId, PLACE.placeId);
      assert.equal(target.cid, PLACE.cid);
      assert.equal(target.featureId, PLACE.featureId);
      assert.equal(target.latitude, PLACE.latitude);
      assert.equal(target.longitude, PLACE.longitude);
      assert.equal(target.name, PLACE.label);
    }
    const hotel = shortcuts(PLACE, ORIGIN, EN_TEXTS, "3-star hotel").find((b) => b.id === "hotel");
    assert.equal(readTarget(params(hotel?.href))?.hotel, true);
    const reviews = shortcuts(PLACE, ORIGIN, EN_TEXTS).find((b) => b.id === "reviews");
    assert.equal(readTarget(params(reviews?.href))?.limit, 1000);
  });

  it("reads the keyword and the coordinate from the Maps search", () => {
    const search = { kind: "list", search: "pet shop", centerLat: -25.5163, centerLng: -54.5854, cards: [] };
    const button = shortcuts(search, ORIGIN, EN_TEXTS).find((b) => b.id === "categories-keyword");
    const target = readTarget(params(button?.href));
    assert.equal(target?.mode, "keyword");
    assert.equal(target?.keyword, "pet shop");
    assert.equal(target?.latitude, -25.5163);
    assert.equal(target?.longitude, -54.5854);
  });

  it("rejects junk: HTML, coordinates off the map, invalid id", () => {
    assert.equal(readTarget({}), null);
    assert.equal(readTarget({ q: "<script>x</script>" }), null);
    assert.equal(readTarget({ placeId: "a b" }), null);
    const target = readTarget({ cid: "123456789", lat: "200", lng: "-54", name: "<b>x</b>" });
    assert.equal(target?.cid, "123456789");
    assert.equal(target?.latitude, null);
    assert.equal(target?.name, null);
    assert.equal(readTarget({ cid: "123456789", limit: "5000" })?.limit, null);
  });

  it("the cost shown in the app is the same as in the extension and the price table", () => {
    assert.equal(COST.categories, price("palavra").charge);
    assert.equal(COST.categories, price("perfil").charge);
    assert.equal(COST.categories, CATEGORIES_PRICE);
    assert.equal(COST.reviewsPer100, REVIEWS_PRICE_PER_100);
    assert.equal(COST.posts, POSTS_PRICE);
    assert.equal(COST.card, CARD_PRICE);
    assert.equal(quote("hotelAvaliacoes"), HOTEL_PRICE);
    assert.equal(reviewsCost(1000), 20);
    assert.equal(reviewsCost(150), 4);
  });

  it("the review card builds the Google link and an SVG QR from the Place ID alone", async () => {
    const card = await reviewCard(readTarget({ placeId: "ChIJpetshopdolago", name: "All Pets" }));
    assert.equal(card?.link, "https://search.google.com/local/writereview?placeid=ChIJpetshopdolago");
    assert.match(card?.svg ?? "", /^<svg[\s\S]*<\/svg>\s*$/);
    assert.equal(await reviewCard(readTarget({ cid: "13701608205067440047" })), null);
  });
});
