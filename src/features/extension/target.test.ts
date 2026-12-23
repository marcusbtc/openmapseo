import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { price } from "@/features/categories/price";
import { quote } from "@/features/gbp/prices";
import { COST, reviewCard, reviewsCost, readTarget } from "./target";

const PLACE = {
  cid: "13701608205067440047",
  placeId: "ChIJpetshopdolago",
  fid: "0x94f69bb168e07f73:0xbe2f6c8ae5f6a0af",
  lat: "-25.4929461",
  lng: "-54.5748205",
  name: "All Pets Pet Shop",
};

describe("target from the address", () => {
  it("reads the place, the hotel mark and the limit", () => {
    const target = readTarget({ ...PLACE, hotel: "1", limit: "1000" });
    assert.equal(target?.placeId, PLACE.placeId);
    assert.equal(target?.cid, PLACE.cid);
    assert.equal(target?.featureId, PLACE.fid);
    assert.equal(target?.latitude, -25.4929461);
    assert.equal(target?.longitude, -54.5748205);
    assert.equal(target?.name, PLACE.name);
    assert.equal(target?.hotel, true);
    assert.equal(target?.limit, 1000);
  });

  it("reads the keyword and the coordinate of a search", () => {
    const target = readTarget({ mode: "keyword", q: "pet shop", lat: "-25.5163", lng: "-54.5854" });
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

  it("the cost shown in the app is the one in the price table", () => {
    assert.equal(COST.categories, price("palavra").charge);
    assert.equal(COST.categories, price("perfil").charge);
    assert.equal(COST.reviewsPer100, 2);
    assert.equal(COST.posts, 5);
    assert.equal(COST.card, 0);
    assert.equal(quote("hotelAvaliacoes"), 3);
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
