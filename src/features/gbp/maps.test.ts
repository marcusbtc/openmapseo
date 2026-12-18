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

  it("reads the CID from the place id inside a full Maps link and from ftid", () => {
    const full = readMapsLink("https://www.google.com/maps/place/Padaria+Bella/@-23.55,-46.66,17z/data=!3m1!4b1!4m6!3m5!1s0x94ce59c8da0aa315:0xd59f9431f2c9776a!8m2!3d-23.55!4d-46.66");
    assert.equal(full?.cid, "15393184993623242602");
    assert.equal(full?.name, "Padaria Bella");
    assert.equal(readMapsLink("https://maps.google.com/?ftid=0x94ce59c8da0aa315:0xd59f9431f2c9776a")?.cid, "15393184993623242602");
    assert.equal(readMapsLink("https://www.google.com/maps/place/X/data=!1s0x0:0x0")?.cid, null);
  });

  it("does not look up with the placeholder name", () => {
    assert.equal(queryName("", { cid: "4242", placeId: null, name: null, latitude: null, longitude: null }), null);
    assert.equal(queryName("Pet Shop Exemplo", null), "Pet Shop Exemplo");
  });
});
