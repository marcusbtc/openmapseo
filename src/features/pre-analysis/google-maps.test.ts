import assert from "node:assert/strict";
import test from "node:test";

import { preAnalysisCopy } from "./copy";
import { FIXTURE } from "./fixtures";
import { googleMapsUrl } from "./google-maps";
import { segmentView } from "./segment-view";

test("the map script carries the key and the language of the screen", () => {
  const url = new URL(googleMapsUrl("key&1", "pt-BR"));
  assert.equal(url.host, "maps.googleapis.com");
  assert.equal(url.searchParams.get("key"), "key&1");
  assert.equal(url.searchParams.get("language"), "pt-BR");
});

test("every place on the map keeps its real position", () => {
  const { listing, posts, reviews, competitors, segment, readAt } = FIXTURE;
  const map = segmentView({ listing, posts, avaliacoes: reviews, concorrentes: competitors, segment, readAt }, preAnalysisCopy())?.map;
  assert.ok(map && segment?.own);
  const own = map.places.find((place) => place.own);
  assert.deepEqual({ latitude: own?.latitude, longitude: own?.longitude }, segment.own);
  assert.equal(map.places.length, segment.places.length + 1);
});
