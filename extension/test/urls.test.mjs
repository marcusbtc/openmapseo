import assert from "node:assert/strict";
import test from "node:test";
import { readUrl } from "../lib/urls.mjs";

const PROFILE = "https://www.google.com/maps/place/Pet+Shop+do+Lago/@-25.5400,-54.5800,17z/data=!4m6!3m5!1sChIJpetshopdolago!8m2!3d-25.5163!4d-54.5854";

test("reads the Place ID and the pin, and ignores the camera", () => {
  const reading = readUrl(PROFILE);
  assert.equal(reading?.kind, "profile");
  assert.equal(reading?.placeId, "ChIJpetshopdolago");
  assert.equal(reading?.latitude, -25.5163);
  assert.equal(reading?.longitude, -54.5854);
  assert.equal(reading?.label, "Pet Shop do Lago");
  assert.notEqual(reading?.latitude, -25.54);
});

test("reads the decimal CID and the hexadecimal CID", () => {
  assert.equal(readUrl("https://maps.google.com/maps?cid=99887766")?.cid, "99887766");
  assert.equal(readUrl("https://www.google.com.br/maps/place/Pet+Shop+do+Lago/data=!1s0x94f6:0x1e240")?.cid, "123456");
  assert.equal(readUrl("https://www.google.com/search?q=banho+e+tosa&ludocid=42")?.cid, "42");
});

test("a URL with only the camera does not become the pin GPS", () => {
  const reading = readUrl("https://www.google.com/maps/@-25.54,-54.58,17z");
  assert.equal(reading?.kind, "list");
  assert.equal(reading?.latitude, null);
  assert.equal(reading?.longitude, null);
});

test("rejects outside sites and internal endpoints", () => {
  assert.equal(readUrl("https://example.com/maps?cid=1"), null);
  assert.equal(readUrl("https://maps.googleapis.com/maps/api/place/details/json?place_id=abc"), null);
  assert.equal(readUrl("not a url"), null);
});

test("recognizes Search, the list and the owner panel", () => {
  assert.equal(readUrl("https://www.google.es/search?q=pet+shop")?.kind, "search");
  assert.equal(readUrl("https://www.google.es/search?q=pet+shop")?.search, "pet shop");
  assert.equal(readUrl("https://business.google.com/locations")?.kind, "owner");
  assert.equal(readUrl("https://www.google.com/maps/search/pet+shop")?.kind, "list");
});
