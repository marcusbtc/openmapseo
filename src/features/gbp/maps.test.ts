import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readMapsLink, queryName } from "./maps";

describe("link do Maps", () => {
  it("reads the CID", () => {
    const hint = readMapsLink("https://maps.google.com/maps?cid=99887766");
    assert.equal(hint?.cid, "99887766");
  });

  it("reads the Place ID and the name in the path", () => {
    const hint = readMapsLink("https://www.google.com/maps/place/Pet+Shop+Exemplo/@-25.5163,-54.5854,17z?q=place_id:ChIJexemplo");
    assert.equal(hint?.placeId, "ChIJexemplo");
    assert.equal(hint?.name, "Pet Shop Exemplo");
    assert.equal(hint?.latitude, -25.5163);
    assert.equal(hint?.longitude, -54.5854);
  });

  it("accepts the google.com host", () => {
    const hint = readMapsLink("https://google.com/maps?cid=15");
    assert.equal(hint?.cid, "15");
  });

  it("rejects a site that is not Maps", () => {
    assert.equal(readMapsLink("https://example.com/loja"), null);
    assert.equal(readMapsLink("https://docs.google.com/document/d/abc/edit"), null);
    assert.equal(readMapsLink("https://www.google.com/search?q=pizza"), null);
    assert.equal(readMapsLink("não é url"), null);
  });

  it("accepts an old Maps shortcut", () => {
    assert.ok(readMapsLink("https://goo.gl/maps/AbCdEf123"));
    assert.ok(readMapsLink("https://g.page/r/CabcDEF/review"));
  });

  it("does not look up with the placeholder name", () => {
    assert.equal(queryName("", { cid: "4242", placeId: null, name: null, latitude: null, longitude: null }), null);
    assert.equal(queryName("Pet Shop Exemplo", null), "Pet Shop Exemplo");
  });
});
